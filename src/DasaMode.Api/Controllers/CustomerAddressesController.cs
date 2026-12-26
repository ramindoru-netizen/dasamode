using System.Data;
using Microsoft.Data.SqlClient;
using System.ComponentModel.DataAnnotations;
using System.Text.RegularExpressions;
using DasaMode.Domain.Entities;
using DasaMode.Api.Authentication;
using DasaMode.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DasaMode.Api.Controllers;

[ApiController]
[Route("api/customer/addresses")]
[Authorize(AuthenticationSchemes = CustomerSession.Scheme, Roles = CustomerSession.Role)]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class CustomerAddressesController(
    UserManager<IdentityUser> users,
    DasaModeDbContext db,
    IWebHostEnvironment environment) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> GetAddresses(CancellationToken cancellationToken)
    {
        if (!environment.IsDevelopment())
            return NotFound();

        var customer = await users.GetUserAsync(User);
        if (customer is null)
            return Unauthorized();

        // Ownership is determined by the signed-in customer, never by a client-supplied ID.
        // Customers without a profile or saved addresses receive an empty array.
        var addresses = await db.CustomerAddresses
            .AsNoTracking()
            .Where(a => a.CustomerProfile.UserId == customer.Id)
            .OrderByDescending(a => a.IsDefaultShipping)
            .ThenByDescending(a => a.IsDefaultBilling)
            .ThenBy(a => a.Id)
            .Select(a => new
            {
                a.Id,
                a.Label,
                a.FirstName,
                a.LastName,
                a.Company,
                a.AddressLine1,
                a.AddressLine2,
                a.CityId,
                cityName = a.City.Name,
                provinceId = a.City.ProvinceId,
                provinceName = a.City.Province.Name,
                provinceCode = a.City.Province.Code,
                countryId = a.City.Province.CountryId,
                countryName = a.City.Province.Country.Name,
                countryCode = a.City.Province.Country.Code,
                isLocationActive = a.City.IsActive &&
                    a.City.Province.IsActive &&
                    a.City.Province.Country.IsActive,
                a.PostalCode,
                a.PhoneNumber,
                a.IsDefaultShipping,
                a.IsDefaultBilling
            })
            .ToListAsync(cancellationToken);

        return Ok(addresses);
    }

    [HttpPost]
    public async Task<IActionResult> CreateAddress(
        [FromBody] CreateCustomerAddressRequest request,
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

        var profileId = await db.CustomerProfiles
            .Where(p => p.UserId == customer.Id)
            .Select(p => (int?)p.Id)
            .SingleOrDefaultAsync(cancellationToken);

        if (profileId is null)
            return Conflict(new { message = "Please complete your customer profile first." });

        var postalCode = await ValidateAddressAsync(request, cancellationToken);

        if (!ModelState.IsValid)
            return ValidationProblem(ModelState);

        var address = new CustomerAddress
        {
            CustomerProfileId = profileId.Value,
            Label = OptionalText(request.Label),
            FirstName = request.FirstName.Trim(),
            LastName = request.LastName.Trim(),
            Company = OptionalText(request.Company),
            AddressLine1 = request.AddressLine1.Trim(),
            AddressLine2 = OptionalText(request.AddressLine2),
            CityId = request.CityId,
            PostalCode = postalCode,
            PhoneNumber = OptionalText(request.PhoneNumber),
            // Defaults are selected explicitly in a separate operation.
            IsDefaultShipping = false,
            IsDefaultBilling = false,
            CreatedAtUtc = DateTime.UtcNow
        };

        db.CustomerAddresses.Add(address);
        await db.SaveChangesAsync(cancellationToken);

        return StatusCode(StatusCodes.Status201Created, new { address.Id });
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> UpdateAddress(
        int id,
        [FromBody] CreateCustomerAddressRequest request,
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

        // An address belonging to another customer is treated as not found.
        var address = await db.CustomerAddresses
            .SingleOrDefaultAsync(a => a.Id == id &&
                a.CustomerProfile.UserId == customer.Id, cancellationToken);

        if (address is null)
            return NotFound();

        var postalCode = await ValidateAddressAsync(request, cancellationToken);
        if (!ModelState.IsValid)
            return ValidationProblem(ModelState);

        address.Label = OptionalText(request.Label);
        address.FirstName = request.FirstName.Trim();
        address.LastName = request.LastName.Trim();
        address.Company = OptionalText(request.Company);
        address.AddressLine1 = request.AddressLine1.Trim();
        address.AddressLine2 = OptionalText(request.AddressLine2);
        address.CityId = request.CityId;
        address.PostalCode = postalCode;
        address.PhoneNumber = OptionalText(request.PhoneNumber);
        address.UpdatedAtUtc = DateTime.UtcNow;

        // Do not modify ownership, CreatedAtUtc or either default flag.
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict(new { message = "The address changed or was deleted. Please reload." });
        }

        return NoContent();
    }

    [HttpDelete("{id:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> DeleteAddress(
        int id,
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

        var address = await db.CustomerAddresses
            .SingleOrDefaultAsync(a => a.Id == id &&
                a.CustomerProfile.UserId == customer.Id, cancellationToken);

        if (address is null)
            return NotFound();

        // Removing a default address leaves that default unset.
        // Never automatically change another saved address.
        db.CustomerAddresses.Remove(address);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict(new { message = "The address is no longer available. Please reload." });
        }

        return NoContent();
    }

    [HttpPut("{id:int}/default-shipping")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public Task<IActionResult> SetDefaultShipping(
        int id,
        [FromHeader(Name = "X-DasaMode-Request")] string? writeHeader,
        CancellationToken cancellationToken) =>
        SetDefaultAsync(id, shipping: true, writeHeader, cancellationToken);

    [HttpPut("{id:int}/default-billing")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public Task<IActionResult> SetDefaultBilling(
        int id,
        [FromHeader(Name = "X-DasaMode-Request")] string? writeHeader,
        CancellationToken cancellationToken) =>
        SetDefaultAsync(id, shipping: false, writeHeader, cancellationToken);

    private async Task<IActionResult> SetDefaultAsync(
        int id, bool shipping, string? writeHeader,
        CancellationToken cancellationToken)
    {
        if (!environment.IsDevelopment())
            return NotFound();

        if (writeHeader != "1")
            return BadRequest(new { message = "The X-DasaMode-Request header must be set to 1." });

        var customer = await users.GetUserAsync(User);
        if (customer is null)
            return Unauthorized();

        try
        {
            // Both saves must succeed together, and competing default changes
            // must not leave two defaults for the same customer and purpose.
            await using var transaction = await db.Database.BeginTransactionAsync(
                IsolationLevel.Serializable, cancellationToken);

            var address = await db.CustomerAddresses
                .SingleOrDefaultAsync(a => a.Id == id &&
                    a.CustomerProfile.UserId == customer.Id, cancellationToken);

            if (address is null)
                return NotFound();

            var locationIsActive = await db.Cities.AnyAsync(c =>
                c.Id == address.CityId && c.IsActive &&
                c.Province.IsActive && c.Province.Country.IsActive,
                cancellationToken);

            if (!locationIsActive)
                return Conflict(new { message = "Select an address with an active location." });

            if (shipping ? address.IsDefaultShipping : address.IsDefaultBilling)
            {
                await transaction.CommitAsync(cancellationToken);
                return NoContent();
            }

            var previousDefault = await db.CustomerAddresses
                .Where(a => a.CustomerProfileId == address.CustomerProfileId &&
                    a.Id != address.Id)
                .SingleOrDefaultAsync(a => shipping ? a.IsDefaultShipping :
                    a.IsDefaultBilling, cancellationToken);

            var now = DateTime.UtcNow;
            if (previousDefault is not null)
            {
                if (shipping)
                    previousDefault.IsDefaultShipping = false;
                else
                    previousDefault.IsDefaultBilling = false;

                previousDefault.UpdatedAtUtc = now;

                // Clear the old filtered unique index entry before setting the new one.
                await db.SaveChangesAsync(cancellationToken);
            }

            if (shipping)
                address.IsDefaultShipping = true;
            else
                address.IsDefaultBilling = true;

            address.UpdatedAtUtc = now;
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);

            return NoContent();
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict(new { message = "The address changed. Please reload and try again." });
        }
        catch (DbUpdateException ex) when (
            ex.InnerException is SqlException { Number: 1205 or 2601 or 2627 })
        {
            return Conflict(new { message = "Another address change occurred. Please reload and try again." });
        }
        catch (SqlException ex) when (ex.Number is 1205 or 2601 or 2627)
        {
            return Conflict(new { message = "Another address change occurred. Please reload and try again." });
        }
    }

    private async Task<string> ValidateAddressAsync(
        CreateCustomerAddressRequest request,
        CancellationToken cancellationToken)
    {
        var location = await db.Cities
            .AsNoTracking()
            .Where(c => c.Id == request.CityId &&
                c.IsActive && c.Province.IsActive && c.Province.Country.IsActive)
            .Select(c => new { CountryCode = c.Province.Country.Code })
            .SingleOrDefaultAsync(cancellationToken);

        if (location is null)
            ModelState.AddModelError(nameof(request.CityId), "Select an active city.");

        if (string.IsNullOrWhiteSpace(request.FirstName))
            ModelState.AddModelError(nameof(request.FirstName), "First name is required.");

        if (string.IsNullOrWhiteSpace(request.LastName))
            ModelState.AddModelError(nameof(request.LastName), "Last name is required.");

        if (string.IsNullOrWhiteSpace(request.AddressLine1))
            ModelState.AddModelError(nameof(request.AddressLine1), "Address is required.");

        var postalCode = request.PostalCode.Trim().ToUpperInvariant();
        if (string.IsNullOrWhiteSpace(postalCode))
        {
            ModelState.AddModelError(nameof(request.PostalCode), "Postal code is required.");
        }
        else if (location?.CountryCode == "CA")
        {
            var compact = postalCode.Replace(" ", "");
            if (!Regex.IsMatch(compact, @"\A[ABCEGHJ-NPRSTVXY][0-9][ABCEGHJ-NPRSTV-Z][0-9][ABCEGHJ-NPRSTV-Z][0-9]\z"))
                ModelState.AddModelError(nameof(request.PostalCode), "Enter a valid Canadian postal code, e.g. A1A 1A1.");
            else
                postalCode = compact.Insert(3, " ");
        }

        return postalCode;
    }

    private static string? OptionalText(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    public sealed class CreateCustomerAddressRequest
    {
        [StringLength(50)]
        public string? Label { get; init; }

        [Required, StringLength(100)]
        public string FirstName { get; init; } = string.Empty;

        [Required, StringLength(100)]
        public string LastName { get; init; } = string.Empty;

        [StringLength(150)]
        public string? Company { get; init; }

        [Required, StringLength(200)]
        public string AddressLine1 { get; init; } = string.Empty;

        [StringLength(200)]
        public string? AddressLine2 { get; init; }

        [Range(1, int.MaxValue)]
        public int CityId { get; init; }

        [Required, StringLength(20)]
        public string PostalCode { get; init; } = string.Empty;

        [StringLength(30)]
        public string? PhoneNumber { get; init; }
    }
}
