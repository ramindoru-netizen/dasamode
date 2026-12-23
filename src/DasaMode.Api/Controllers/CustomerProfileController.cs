using System.ComponentModel.DataAnnotations;
using DasaMode.Api.Authentication;
using DasaMode.Domain.Entities;
using DasaMode.Domain.Enums;
using DasaMode.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace DasaMode.Api.Controllers;

[ApiController]
[Route("api/customer/profile")]
[Authorize(AuthenticationSchemes = CustomerSession.Scheme, Roles = CustomerSession.Role)]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class CustomerProfileController(
    UserManager<IdentityUser> users,
    DasaModeDbContext db,
    IWebHostEnvironment environment) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> GetProfile(CancellationToken cancellationToken)
    {
        if (!environment.IsDevelopment())
            return NotFound();

        var customer = await users.GetUserAsync(User);
        if (customer is null)
            return Unauthorized();

        var profile = await db.CustomerProfiles
            .AsNoTracking()
            .SingleOrDefaultAsync(x => x.UserId == customer.Id, cancellationToken);

        // Existing accounts may not have filled in their profile yet.
        // A read request never creates a database record.
        return Ok(ProfileResponse(customer, profile));
    }

    [HttpPut]
    public async Task<IActionResult> SaveProfile(
        UpdateCustomerProfileRequest request,
        [FromHeader(Name = "X-DasaMode-Request")] string? writeHeader,
        CancellationToken cancellationToken)
    {
        if (!environment.IsDevelopment())
            return NotFound();

        if (writeHeader != "1")
            return BadRequest(new { message = "The X-DasaMode-Request header must be set to 1." });

        var customer = await users.GetUserAsync(User);
        if (customer is null)
            return Unauthorized();

        if (string.IsNullOrWhiteSpace(request.FirstName))
            ModelState.AddModelError(nameof(request.FirstName), "First name is required.");

        if (string.IsNullOrWhiteSpace(request.LastName))
            ModelState.AddModelError(nameof(request.LastName), "Last name is required.");

        if (request.Gender is Gender gender && !Enum.IsDefined(gender))
            ModelState.AddModelError(nameof(request.Gender), "Select a valid gender.");

        if (request.DateOfBirth is DateOnly birthDate &&
            birthDate > DateOnly.FromDateTime(DateTime.UtcNow))
        {
            ModelState.AddModelError(nameof(request.DateOfBirth),
                "Date of birth cannot be in the future.");
        }

        if (!ModelState.IsValid)
            return ValidationProblem(ModelState);

        // Never accept a customer ID or email from the request body.
        var profile = await db.CustomerProfiles
            .SingleOrDefaultAsync(x => x.UserId == customer.Id, cancellationToken);

        var creating = profile is null;
        if (profile is null)
        {
            profile = new CustomerProfile
            {
                UserId = customer.Id,
                CreatedAtUtc = DateTime.UtcNow
            };
            db.CustomerProfiles.Add(profile);
        }
        else
        {
            profile.UpdatedAtUtc = DateTime.UtcNow;
        }

        profile.FirstName = request.FirstName.Trim();
        profile.LastName = request.LastName.Trim();
        profile.Gender = request.Gender;
        profile.DateOfBirth = request.DateOfBirth;

        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException ex) when (
            creating && ex.InnerException is SqlException { Number: 2601 or 2627 })
        {
            // The unique UserId index prevents two simultaneous profile creations.
            return Conflict(new
            {
                message = "Your profile was created by another request. Please reload and try again."
            });
        }

        return Ok(ProfileResponse(customer, profile));
    }

    private static object ProfileResponse(IdentityUser customer, CustomerProfile? profile) =>
        new
        {
            hasProfile = profile is not null,
            customer.Email,
            customer.EmailConfirmed,
            phoneNumber = customer.PhoneNumberConfirmed ? customer.PhoneNumber : null,
            customer.PhoneNumberConfirmed,
            firstName = profile?.FirstName,
            lastName = profile?.LastName,
            gender = profile?.Gender is Gender gender ? (byte?)gender : null,
            dateOfBirth = profile?.DateOfBirth
        };

    public sealed class UpdateCustomerProfileRequest
    {
        [Required, StringLength(100)]
        public string FirstName { get; init; } = string.Empty;

        [Required, StringLength(100)]
        public string LastName { get; init; } = string.Empty;

        public Gender? Gender { get; init; }

        public DateOnly? DateOfBirth { get; init; }
    }
}
