using System.ComponentModel.DataAnnotations;
using DasaMode.Domain.Entities;
using DasaMode.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace DasaMode.Api.Controllers;

[ApiController]
[Route("api/admin/colors")]
[Authorize(Roles = "Admin")]
public class AdminColorsController : ControllerBase
{
    private const string InvalidHexCodeMessage = "Enter a six-digit hex code such as #9AA785.";
    private readonly DasaModeDbContext _dbContext;

    public AdminColorsController(DasaModeDbContext dbContext)
    {
        _dbContext = dbContext;
    }

    [HttpGet]
    public async Task<ActionResult<List<ColorResponse>>> GetColors(
        CancellationToken cancellationToken)
    {
        var colors = await _dbContext.Colors
            .AsNoTracking()
            .OrderBy(color => color.Name)
            .Select(color => new ColorResponse(
                color.Id,
                color.Name,
                color.HexCode,
                color.IsActive))
            .ToListAsync(cancellationToken);

        return Ok(colors);
    }

    [HttpPost]
    public async Task<ActionResult<ColorResponse>> CreateColor(
        CreateColorRequest request,
        CancellationToken cancellationToken)
    {
        var hexCode = NormalizeHexCode(request.HexCode);
        if (hexCode is null)
        {
            return BadRequest(new { message = InvalidHexCodeMessage });
        }

        var color = new Color
        {
            Name = request.Name.Trim(),
            HexCode = hexCode,
            IsActive = true
        };

        _dbContext.Colors.Add(color);

        try
        {
            await _dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception)
            when (exception.InnerException is SqlException { Number: 2601 or 2627 })
        {
            return Conflict(new
            {
                message = "A color with this name already exists."
            });
        }

        var response = new ColorResponse(
            color.Id,
            color.Name,
            color.HexCode,
            color.IsActive);

        return StatusCode(StatusCodes.Status201Created, response);
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> UpdateColor(
        int id,
        UpdateColorRequest request,
        CancellationToken cancellationToken)
    {
        var color = await _dbContext.Colors
            .SingleOrDefaultAsync(color => color.Id == id, cancellationToken);

        if (color is null)
        {
            return NotFound();
        }

        var hexCode = NormalizeHexCode(request.HexCode);
        if (hexCode is null)
        {
            return BadRequest(new { message = InvalidHexCodeMessage });
        }

        color.Name = request.Name.Trim();
        color.HexCode = hexCode;
        color.IsActive = request.IsActive!.Value;

        try
        {
            await _dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception)
            when (exception.InnerException is SqlException { Number: 2601 or 2627 })
        {
            return Conflict(new
            {
                message = "A color with this name already exists."
            });
        }

        return NoContent();
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> DeleteColor(
        int id,
        CancellationToken cancellationToken)
    {
        try
        {
            var deletedCount = await _dbContext.Colors
                .Where(color => color.Id == id)
                .ExecuteDeleteAsync(cancellationToken);

            return deletedCount == 0 ? NotFound() : NoContent();
        }
        catch (SqlException exception) when (exception.Number == 547)
        {
            return Conflict(new
            {
                message = "This color is in use. You can deactivate it instead."
            });
        }
    }

    private static string? NormalizeHexCode(string? value)
    {
        var digits = value?.Trim();
        if (string.IsNullOrEmpty(digits)) return null;

        if (digits[0] == '#') digits = digits[1..];
        return digits.Length == 6 && digits.All(char.IsAsciiHexDigit)
            ? $"#{digits.ToUpperInvariant()}"
            : null;
    }

    public sealed record ColorResponse(
        int Id,
        string Name,
        string? HexCode,
        bool IsActive);

    public sealed record CreateColorRequest(
        [Required, StringLength(100)] string Name,
        string? HexCode);

    public sealed record UpdateColorRequest(
        [Required, StringLength(100)] string Name,
        string? HexCode,
        [Required] bool? IsActive);
}
