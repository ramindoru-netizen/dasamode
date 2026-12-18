using System.ComponentModel.DataAnnotations;
using System.Data;
using System.Text;
using DasaMode.Api.Services;
using DasaMode.Api.Authentication;
using Microsoft.AspNetCore.Authentication;
using DasaMode.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.WebUtilities;

namespace DasaMode.Api.Controllers;

[ApiController]
[Route("api/customer/auth")]
public sealed class CustomerAuthController(
    UserManager<IdentityUser> users,
    RoleManager<IdentityRole> roles,
    DasaModeDbContext db,
    IWebHostEnvironment environment,
    IEmailVerificationSender emailSender,
    SignInManager<IdentityUser> signIn) : ControllerBase
{
    // Public registration stays development-only until email verification
    // delivery, confirmation, and the customer sign-in flow are ready.
    [AllowAnonymous]
    [EnableRateLimiting("CustomerRegistration")]
    [HttpPost("register")]
    public async Task<IActionResult> Register(
        RegisterCustomerRequest request,
        [FromHeader(Name = "X-DasaMode-Request")] string? writeHeader,
        CancellationToken cancellationToken)
    {
        if (!environment.IsDevelopment())
            return NotFound();

        if (writeHeader != "1")
            return BadRequest(new { message = "The X-DasaMode-Request header must be set to 1." });

        var email = request.Email.Trim();
        var normalizedEmail = users.NormalizeEmail(email);
        var normalizedName = users.NormalizeName(email);
        await using var transaction = await db.Database.BeginTransactionAsync(
            IsolationLevel.Serializable, cancellationToken);

        if (!await roles.RoleExistsAsync("Customer"))
            return StatusCode(503, new { message = "Customer registration is not configured." });

        // Never turn an existing staff or customer account into another account.
        if (await db.Users.AnyAsync(user => user.NormalizedEmail == normalizedEmail ||
            user.NormalizedUserName == normalizedName, cancellationToken))
        {
            return Conflict(new { message = "An account cannot be created with these details." });
        }

        var customer = new IdentityUser
        {
            UserName = email,
            Email = email,
            EmailConfirmed = false,
            PhoneNumberConfirmed = false,
            LockoutEnabled = true
        };

        var result = await users.CreateAsync(customer, request.Password);
        if (!result.Succeeded)
            return IdentityErrors(result);

        result = await users.AddToRoleAsync(customer, "Customer");
        if (!result.Succeeded)
            return IdentityErrors(result);

        await transaction.CommitAsync(cancellationToken);

        // Delivery occurs after the database commit. The customer can request
        // another verification email if the original delivery is missed.
        await SendConfirmationAsync(customer, cancellationToken);

        // No cookie, access token, or confirmation token is returned to the client.
        return StatusCode(StatusCodes.Status201Created, new
        {
            customer.Email,
            emailVerificationRequired = true
        });
    }

    [AllowAnonymous]
    [EnableRateLimiting("CustomerRegistration")]
    [HttpPost("request-email-verification")]
    public async Task<IActionResult> RequestEmailVerification(
        RequestEmailVerificationRequest request,
        [FromHeader(Name = "X-DasaMode-Request")] string? writeHeader,
        CancellationToken cancellationToken)
    {
        if (!environment.IsDevelopment())
            return NotFound();

        if (writeHeader != "1")
            return BadRequest(new { message = "The X-DasaMode-Request header must be set to 1." });

        var customer = await FindCustomerAsync(request.Email);
        if (customer is { EmailConfirmed: false })
            await SendConfirmationAsync(customer, cancellationToken);

        // Do not indicate whether a customer account exists.
        return Accepted(new { message = "If verification is needed, instructions will be sent." });
    }

    [AllowAnonymous]
    [EnableRateLimiting("CustomerEmailConfirm")]
    [HttpPost("confirm-email")]
    public async Task<IActionResult> ConfirmEmail(
        ConfirmEmailRequest request,
        [FromHeader(Name = "X-DasaMode-Request")] string? writeHeader)
    {
        if (!environment.IsDevelopment())
            return NotFound();

        if (writeHeader != "1")
            return BadRequest(new { message = "The X-DasaMode-Request header must be set to 1." });

        var customer = await FindCustomerAsync(request.Email);
        if (customer is null || customer.EmailConfirmed)
            return InvalidConfirmation();

        string token;
        try
        {
            token = Encoding.UTF8.GetString(WebEncoders.Base64UrlDecode(request.Token));
        }
        catch (FormatException)
        {
            return InvalidConfirmation();
        }

        var result = await users.ConfirmEmailAsync(customer, token);
        return result.Succeeded ? Ok(new { emailConfirmed = true }) : InvalidConfirmation();
    }

    [AllowAnonymous]
    [EnableRateLimiting("CustomerLogin")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    [HttpPost("login")]
    public async Task<IActionResult> Login(
        LoginCustomerRequest request,
        [FromHeader(Name = "X-DasaMode-Request")] string? writeHeader)
    {
        if (!environment.IsDevelopment())
            return NotFound();

        if (writeHeader != "1")
            return BadRequest(new { message = "The X-DasaMode-Request header must be set to 1." });

        var customer = await FindCustomerAsync(request.Email);
        if (customer is null || !customer.EmailConfirmed)
            return Unauthorized(new { message = "Invalid credentials or account not verified." });

        var result = await signIn.CheckPasswordSignInAsync(
            customer, request.Password, lockoutOnFailure: true);
        if (!result.Succeeded)
            return Unauthorized(new { message = "Invalid credentials or account not verified." });

        // CheckPasswordSignInAsync does not issue a cookie. Sign in only with the
        // dedicated customer scheme, leaving the staff Identity session alone.
        var principal = await signIn.CreateUserPrincipalAsync(customer);
        await HttpContext.SignInAsync(CustomerSession.Scheme, principal,
            new AuthenticationProperties { IsPersistent = false, AllowRefresh = false });

        return Ok(new { customer.Id, customer.Email, customer.EmailConfirmed });
    }

    [Authorize(AuthenticationSchemes = CustomerSession.Scheme, Roles = CustomerSession.Role)]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    [HttpGet("me")]
    public async Task<IActionResult> Me()
    {
        if (!environment.IsDevelopment())
            return NotFound();

        var customer = await users.GetUserAsync(User);
        if (customer is null)
            return Unauthorized();

        return Ok(new { customer.Id, customer.Email, customer.EmailConfirmed });
    }

    [Authorize(AuthenticationSchemes = CustomerSession.Scheme, Roles = CustomerSession.Role)]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    [HttpPost("logout")]
    public async Task<IActionResult> Logout(
        [FromHeader(Name = "X-DasaMode-Request")] string? writeHeader)
    {
        if (!environment.IsDevelopment())
            return NotFound();

        if (writeHeader != "1")
            return BadRequest(new { message = "The X-DasaMode-Request header must be set to 1." });

        await HttpContext.SignOutAsync(CustomerSession.Scheme);
        return NoContent();
    }

    public sealed class LoginCustomerRequest
    {
        [Required, EmailAddress, StringLength(256)]
        public string Email { get; init; } = string.Empty;

        [Required, StringLength(128)]
        public string Password { get; init; } = string.Empty;
    }

    private IActionResult InvalidConfirmation() =>
        BadRequest(new { message = "The confirmation token is invalid, expired, or already used." });

    private async Task<IdentityUser?> FindCustomerAsync(string email)
    {
        var customer = await users.FindByNameAsync(email.Trim());
        if (customer is null || customer.NormalizedEmail != users.NormalizeEmail(email.Trim()))
            return null;

        var accountRoles = await users.GetRolesAsync(customer);
        return accountRoles.Count == 1 && accountRoles.Contains("Customer") ? customer : null;
    }

    private async Task SendConfirmationAsync(IdentityUser customer, CancellationToken cancellationToken)
    {
        var token = await users.GenerateEmailConfirmationTokenAsync(customer);
        var encoded = WebEncoders.Base64UrlEncode(Encoding.UTF8.GetBytes(token));
        await emailSender.SendAsync(customer.Email!, encoded, cancellationToken);
    }

    public sealed class RequestEmailVerificationRequest
    {
        [Required, EmailAddress, StringLength(256)]
        public string Email { get; init; } = string.Empty;
    }

    public sealed class ConfirmEmailRequest
    {
        [Required, EmailAddress, StringLength(256)]
        public string Email { get; init; } = string.Empty;

        [Required, StringLength(4096)]
        public string Token { get; init; } = string.Empty;
    }

    private IActionResult IdentityErrors(IdentityResult result)
    {
        foreach (var error in result.Errors)
            ModelState.AddModelError(error.Code, error.Description);
        return ValidationProblem(ModelState);
    }

    public sealed class RegisterCustomerRequest
    {
        [Required, EmailAddress, StringLength(256)]
        public string Email { get; init; } = string.Empty;

        [Required, StringLength(128, MinimumLength = 8)]
        public string Password { get; init; } = string.Empty;
    }
}
