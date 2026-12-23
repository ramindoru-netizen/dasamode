using DasaMode.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DasaMode.Api.Controllers;

[ApiController]
[Route("api/locations")]
[AllowAnonymous]
public class LocationsController : ControllerBase
{
    private readonly DasaModeDbContext _context;

    public LocationsController(DasaModeDbContext context)
    {
        _context = context;
    }

    [HttpGet("countries")]
    public async Task<IActionResult> GetCountries(
        CancellationToken cancellationToken)
    {
        var countries = await _context.Countries
            .AsNoTracking()
            .Where(x => x.IsActive)
            .OrderBy(x => x.Name)
            .Select(x => new
            {
                x.Id,
                x.Name,
                x.Code
            })
            .ToListAsync(cancellationToken);

        return Ok(countries);
    }

    [HttpGet("provinces/{countryId:int}")]
    public async Task<IActionResult> GetProvinces(
        int countryId,
        CancellationToken cancellationToken)
    {
        if (countryId <= 0)
            return BadRequest("Invalid country ID.");

        var provinces = await _context.Provinces
            .AsNoTracking()
            .Where(x => x.CountryId == countryId
                && x.IsActive
                && x.Country.IsActive)
            .OrderBy(x => x.Name)
            .Select(x => new
            {
                x.Id,
                x.Name,
                x.Code
            })
            .ToListAsync(cancellationToken);

        return Ok(provinces);
    }

    [HttpGet("cities/{provinceId:int}")]
    public async Task<IActionResult> GetCities(
        int provinceId,
        [FromQuery] string? search,
        CancellationToken cancellationToken)
    {
        if (provinceId <= 0)
            return BadRequest("Invalid province ID.");

        search = search?.Trim();

        if (string.IsNullOrEmpty(search)
            || search.Length < 2)
            return BadRequest("Enter at least two characters.");

        if (search.Length > 150)
            return BadRequest("Search text is too long.");

        var cities = await _context.Cities
            .AsNoTracking()
            .Where(x => x.ProvinceId == provinceId
                && x.IsActive
                && x.Province.IsActive
                && x.Province.Country.IsActive
                && x.Name.StartsWith(search))
            .OrderBy(x => x.Name)
            .ThenBy(x => x.Id)
            .Take(50)
            .Select(x => new
            {
                x.Id,
                x.Name
            })
            .ToListAsync(cancellationToken);

        return Ok(cities);
    }
}