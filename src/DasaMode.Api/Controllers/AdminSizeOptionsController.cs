using System.ComponentModel.DataAnnotations;
using DasaMode.Domain.Entities;
using DasaMode.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace DasaMode.Api.Controllers;

[ApiController]
[Route("api/admin/size-options")]
[Authorize(Roles = "Admin")]
public class AdminSizeOptionsController(DasaModeDbContext dbContext) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<List<SizeOptionResponse>>> GetSizeOptions(CancellationToken cancellationToken)
    {
        var groups = await dbContext.SizeGroups.AsNoTracking()
            .ToDictionaryAsync(group => group.Id, group => group.Name, cancellationToken);

        var options = await dbContext.SizeOptions.AsNoTracking()
            .OrderBy(item => item.SortOrder)
            .ThenBy(item => item.Label)
            .ToListAsync(cancellationToken);

        var response = options
            .Where(option => groups.ContainsKey(option.SizeGroupId))
            .Select(option => new SizeOptionResponse(
                option.Id,
                option.SizeGroupId,
                groups[option.SizeGroupId],
                option.Label,
                option.SortOrder,
                option.IsActive))
            .OrderBy(item => item.SizeGroupName)
            .ThenBy(item => item.SortOrder)
            .ThenBy(item => item.Label)
            .ToList();

        return Ok(response);
    }

    [HttpPost]
    public async Task<ActionResult<SizeOptionResponse>> CreateSizeOption(CreateSizeOptionRequest request, CancellationToken cancellationToken)
    {
        if (!await dbContext.SizeGroups.AnyAsync(group => group.Id == request.SizeGroupId, cancellationToken)) return BadRequest(new { message = "Select a valid size group." });
        var item = new SizeOption { SizeGroupId = request.SizeGroupId, Label = request.Label.Trim(), SortOrder = request.SortOrder, IsActive = true };
        dbContext.SizeOptions.Add(item);
        try { await dbContext.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: 2601 or 2627 })
        { return Conflict(new { message = "A size option with this label already exists in the selected group." }); }
        var groupName = await dbContext.SizeGroups.Where(group => group.Id == item.SizeGroupId).Select(group => group.Name).SingleAsync(cancellationToken);
        return StatusCode(201, new SizeOptionResponse(item.Id, item.SizeGroupId, groupName, item.Label, item.SortOrder, item.IsActive));
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> UpdateSizeOption(int id, UpdateSizeOptionRequest request, CancellationToken cancellationToken)
    {
        if (!await dbContext.SizeGroups.AnyAsync(group => group.Id == request.SizeGroupId, cancellationToken)) return BadRequest(new { message = "Select a valid size group." });
        var item = await dbContext.SizeOptions.SingleOrDefaultAsync(item => item.Id == id, cancellationToken);
        if (item is null) return NotFound();
        item.SizeGroupId = request.SizeGroupId; item.Label = request.Label.Trim(); item.SortOrder = request.SortOrder; item.IsActive = request.IsActive!.Value;
        try { await dbContext.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: 2601 or 2627 })
        { return Conflict(new { message = "A size option with this label already exists in the selected group." }); }
        return NoContent();
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> DeleteSizeOption(int id, CancellationToken cancellationToken)
    {
        var count = await dbContext.SizeOptions.Where(item => item.Id == id).ExecuteDeleteAsync(cancellationToken);
        return count == 0 ? NotFound() : NoContent();
    }

    public sealed record SizeOptionResponse(int Id, int SizeGroupId, string SizeGroupName, string Label, int SortOrder, bool IsActive);
    public sealed record CreateSizeOptionRequest([Required] int SizeGroupId, [Required, StringLength(100)] string Label, int SortOrder);
    public sealed record UpdateSizeOptionRequest([Required] int SizeGroupId, [Required, StringLength(100)] string Label, int SortOrder, [Required] bool? IsActive);
}
