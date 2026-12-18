using System.ComponentModel.DataAnnotations;
using System.Data;
using DasaMode.Api.Authentication;
using DasaMode.Api.Services;
using DasaMode.Infrastructure.Data;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace DasaMode.Api.Controllers;

[ApiController]
[Route("api/customer/auth")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class CustomerPhoneAuthController(
    UserManager<IdentityUser> users,
    SignInManager<IdentityUser> signIn,
    DasaModeDbContext db,
    IWebHostEnvironment environment,
    IEnumerable<ISmsVerificationService> smsProviders) : ControllerBase
{
    // This feature is development-only until a real provider and production
    // database-level phone uniqueness are configured.
    private ISmsVerificationService? Sms => smsProviders.SingleOrDefault();

    [Authorize(AuthenticationSchemes = CustomerSession.Scheme, Roles = CustomerSession.Role)]
    [EnableRateLimiting("CustomerSmsStart")]
    [HttpPost("link-phone/request")]
    public async Task<IActionResult> RequestLinkPhone(
        LinkPhoneRequest request,
        [FromHeader(Name = "X-DasaMode-Request")] string? writeHeader,
        CancellationToken cancellationToken)
    {
        if (!environment.IsDevelopment() || Sms is not { } sms)
            return NotFound();
        if (writeHeader != "1")
            return MissingHeader();

        var customer = await users.GetUserAsync(User);
        if (customer is null || !customer.EmailConfirmed)
            return Unauthorized();

        // Adding a sign-in credential requires a recent password check.
        var result = await signIn.CheckPasswordSignInAsync(customer, request.Password, lockoutOnFailure: true);
        if (!result.Succeeded)
            return Unauthorized(new { message = "Password verification failed." });

        if (await PhoneUsedByAnotherAsync(request.PhoneNumber, customer.Id, cancellationToken))
            return Conflict(new { message = "This phone number cannot be linked." });

        try
        {
            var challengeId = await sms.StartAsync(
                request.PhoneNumber, await BindingAsync(customer, "link"), cancellationToken);
            return Accepted(new { challengeId, expiresInSeconds = 300 });
        }
        catch (InvalidOperationException)
        {
            return StatusCode(429, new { message = "Please wait before requesting another code." });
        }
    }

    [Authorize(AuthenticationSchemes = CustomerSession.Scheme, Roles = CustomerSession.Role)]
    [EnableRateLimiting("CustomerSmsVerify")]
    [HttpPost("link-phone/confirm")]
    public async Task<IActionResult> ConfirmLinkPhone(
        VerifyPhoneRequest request,
        [FromHeader(Name = "X-DasaMode-Request")] string? writeHeader,
        CancellationToken cancellationToken)
    {
        if (!environment.IsDevelopment() || Sms is not { } sms)
            return NotFound();
        if (writeHeader != "1")
            return MissingHeader();

        // Serialize the uniqueness check and write so two customers cannot
        // claim the same number through simultaneous confirmations.
        await using var transaction = await db.Database.BeginTransactionAsync(
            IsolationLevel.Serializable, cancellationToken);
        var customer = await users.GetUserAsync(User);
        if (customer is null || !customer.EmailConfirmed || await users.IsLockedOutAsync(customer))
            return Unauthorized();

        if (await PhoneUsedByAnotherAsync(request.PhoneNumber, customer.Id, cancellationToken))
            return Conflict(new { message = "This phone number cannot be linked." });

        if (!await sms.VerifyAsync(request.PhoneNumber, await BindingAsync(customer, "link"),
                request.ChallengeId, request.Code, cancellationToken))
            return InvalidCode();

        // Identity updates its security stamp when the phone credential changes.
        var result = await users.SetPhoneNumberAsync(customer, request.PhoneNumber);
        if (!result.Succeeded)
            return Conflict(new { message = "The phone number could not be saved." });
        customer.PhoneNumberConfirmed = true;
        result = await users.UpdateAsync(customer);
        if (!result.Succeeded)
            return Conflict(new { message = "The phone confirmation could not be saved." });

        await transaction.CommitAsync(cancellationToken);
        // Refresh only the customer session with the new security stamp.
        await IssueCustomerSessionAsync(customer);
        return Ok(new { phoneNumber = customer.PhoneNumber, phoneNumberConfirmed = true });
    }

    [AllowAnonymous]
    [EnableRateLimiting("CustomerSmsStart")]
    [HttpPost("sms/request")]
    public async Task<IActionResult> RequestSmsLogin(
        PhoneRequest request,
        [FromHeader(Name = "X-DasaMode-Request")] string? writeHeader,
        CancellationToken cancellationToken)
    {
        if (!environment.IsDevelopment() || Sms is not { } sms)
            return NotFound();
        if (writeHeader != "1")
            return MissingHeader();

        // Unknown, unverified and locked accounts get an indistinguishable response.
        var challengeId = Guid.NewGuid().ToString("N");
        var customer = await FindVerifiedPhoneCustomerAsync(request.PhoneNumber, cancellationToken);
        if (customer is not null)
        {
            try
            {
                challengeId = await sms.StartAsync(request.PhoneNumber,
                    await BindingAsync(customer, "login"), cancellationToken);
            }
            catch (InvalidOperationException)
            {
                // Do not reveal account existence or provider cooldown state.
            }
        }
        return Accepted(new
        {
            challengeId,
            expiresInSeconds = 300,
            message = "If the number is eligible, a verification code will be sent."
        });
    }

    [AllowAnonymous]
    [EnableRateLimiting("CustomerSmsVerify")]
    [HttpPost("sms/login")]
    public async Task<IActionResult> SmsLogin(
        VerifyPhoneRequest request,
        [FromHeader(Name = "X-DasaMode-Request")] string? writeHeader,
        CancellationToken cancellationToken)
    {
        if (!environment.IsDevelopment() || Sms is not { } sms)
            return NotFound();
        if (writeHeader != "1")
            return MissingHeader();

        var customer = await FindVerifiedPhoneCustomerAsync(request.PhoneNumber, cancellationToken);
        if (customer is null || !await sms.VerifyAsync(request.PhoneNumber,
                await BindingAsync(customer, "login"), request.ChallengeId, request.Code, cancellationToken))
            return InvalidCode();

        await IssueCustomerSessionAsync(customer);
        return Ok(new { customer.Id, customer.Email, customer.EmailConfirmed });
    }

    private async Task<IdentityUser?> FindVerifiedPhoneCustomerAsync(
        string phoneNumber, CancellationToken cancellationToken)
    {
        var candidates = await db.Users.Where(user =>
            user.PhoneNumber == phoneNumber && user.PhoneNumberConfirmed && user.EmailConfirmed)
            .Take(2).ToListAsync(cancellationToken);
        if (candidates.Count != 1)
            return null;
        var customer = candidates[0];
        var roles = await users.GetRolesAsync(customer);
        return roles.Count == 1 && roles.Contains(CustomerSession.Role) &&
            !await users.IsLockedOutAsync(customer) ? customer : null;
    }

    private Task<bool> PhoneUsedByAnotherAsync(string phoneNumber, string customerId,
        CancellationToken cancellationToken) =>
        db.Users.AnyAsync(user => user.Id != customerId && user.PhoneNumber == phoneNumber &&
            user.PhoneNumberConfirmed, cancellationToken);

    private async Task<string> BindingAsync(IdentityUser customer, string operation) =>
        $"{operation}:{customer.Id}:{await users.GetSecurityStampAsync(customer)}";

    private async Task IssueCustomerSessionAsync(IdentityUser customer)
    {
        var principal = await signIn.CreateUserPrincipalAsync(customer);
        await HttpContext.SignInAsync(CustomerSession.Scheme, principal,
            new AuthenticationProperties { IsPersistent = false, AllowRefresh = false });
    }

    private IActionResult MissingHeader() =>
        BadRequest(new { message = "The X-DasaMode-Request header must be set to 1." });
    private IActionResult InvalidCode() =>
        Unauthorized(new { message = "The verification code is invalid or expired." });

    public class PhoneRequest
    {
        [Required, RegularExpression(@"^\+[1-9][0-9]{7,14}$")]
        public string PhoneNumber { get; init; } = string.Empty;
    }

    public sealed class LinkPhoneRequest : PhoneRequest
    {
        [Required, StringLength(128)]
        public string Password { get; init; } = string.Empty;
    }

    public sealed class VerifyPhoneRequest : PhoneRequest
    {
        [Required, StringLength(32, MinimumLength = 32)]
        public string ChallengeId { get; init; } = string.Empty;

        [Required, RegularExpression(@"^[0-9]{6}$")]
        public string Code { get; init; } = string.Empty;
    }
}
