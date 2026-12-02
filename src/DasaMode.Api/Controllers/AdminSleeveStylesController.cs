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
[Route("api/admin/sleeve-styles")]
[Authorize(Roles = "Admin")]
public class AdminSleeveStylesController : ControllerBase
{
    private readonly DasaModeDbContext _dbContext;

    public AdminSleeveStylesController(DasaModeDbContext dbContext)
    {
        _dbContext = dbContext;
    }

    [HttpGet]
    public async Task<ActionResult<List<SleeveStyleResponse>>> GetSleeveStyles(
        CancellationToken cancellationToken)
    {
        var sleeveStyles = await _dbContext.SleeveStyles
            .AsNoTracking()
            .OrderBy(style => style.Name)
            .Select(style => new SleeveStyleResponse(
                style.Id,
                style.Name,
                style.IsActive))
            .ToListAsync(cancellationToken);

        return Ok(sleeveStyles);
    }

    [HttpPost]
    public async Task<ActionResult<SleeveStyleResponse>> CreateSleeveStyle(
        CreateSleeveStyleRequest request,
        CancellationToken cancellationToken)
    {
        var sleeveStyle = new SleeveStyle
        {
            Name = request.Name.Trim(),
            IsActive = true
        };

        _dbContext.SleeveStyles.Add(sleeveStyle);

        try
        {
            await _dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception)
            when (exception.InnerException is SqlException { Number: 2601 or 2627 })
        {
            return Conflict(new
            {
                message = "A sleeve style with this name already exists."
            });
        }

        var response = new SleeveStyleResponse(
            sleeveStyle.Id,
            sleeveStyle.Name,
            sleeveStyle.IsActive);

        return StatusCode(StatusCodes.Status201Created, response);
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> UpdateSleeveStyle(
        int id,
        UpdateSleeveStyleRequest request,
        CancellationToken cancellationToken)
    {
        var sleeveStyle = await _dbContext.SleeveStyles
            .SingleOrDefaultAsync(style => style.Id == id, cancellationToken);

        if (sleeveStyle is null)
        {
            return NotFound();
        }

        sleeveStyle.Name = request.Name.Trim();
        sleeveStyle.IsActive = request.IsActive!.Value;

        try
        {
            await _dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception)
            when (exception.InnerException is SqlException { Number: 2601 or 2627 })
        {
            return Conflict(new
            {
                message = "A sleeve style with this name already exists."
            });
        }

        return NoContent();
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> DeleteSleeveStyle(
        int id,
        CancellationToken cancellationToken)
    {
        try
        {
            var deletedCount = await _dbContext.SleeveStyles
                .Where(style => style.Id == id)
                .ExecuteDeleteAsync(cancellationToken);

            return deletedCount == 0 ? NotFound() : NoContent();
        }
        catch (SqlException exception) when (exception.Number == 547)
        {
            return Conflict(new
            {
                message = "This sleeve style is in use. You can deactivate it instead."
            });
        }
    }

    public sealed record SleeveStyleResponse(int Id, string Name, bool IsActive);

    public sealed record CreateSleeveStyleRequest(
        [Required, StringLength(100)] string Name);

    public sealed record UpdateSleeveStyleRequest(
        [Required, StringLength(100)] string Name,
        [Required] bool? IsActive);
}