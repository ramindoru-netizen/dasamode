using System.ComponentModel.DataAnnotations;
using DasaMode.Domain.Entities;
using DasaMode.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace DasaMode.Api.Controllers;

[ApiController]
[Route("api/admin/size-groups")]
[Authorize(Roles = "Admin")]
public class AdminSizeGroupsController(DasaModeDbContext dbContext) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<List<SizeGroupResponse>>> GetSizeGroups(CancellationToken cancellationToken) =>
        Ok(await dbContext.SizeGroups.AsNoTracking().OrderBy(item => item.Name)
            .Select(item => new SizeGroupResponse(item.Id, item.Name, item.IsActive))
            .ToListAsync(cancellationToken));

    [HttpPost]
    public async Task<ActionResult<SizeGroupResponse>> CreateSizeGroup(CreateSizeGroupRequest request, CancellationToken cancellationToken)
    {
        var item = new SizeGroup { Name = request.Name.Trim(), IsActive = true };
        dbContext.SizeGroups.Add(item);
        try { await dbContext.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: 2601 or 2627 })
        { return Conflict(new { message = "A size group with this name already exists." }); }
        return StatusCode(201, new SizeGroupResponse(item.Id, item.Name, item.IsActive));
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> UpdateSizeGroup(int id, UpdateSizeGroupRequest request, CancellationToken cancellationToken)
    {
        var item = await dbContext.SizeGroups.SingleOrDefaultAsync(item => item.Id == id, cancellationToken);
        if (item is null) return NotFound();
        item.Name = request.Name.Trim(); item.IsActive = request.IsActive!.Value;
        try { await dbContext.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: 2601 or 2627 })
        { return Conflict(new { message = "A size group with this name already exists." }); }
        return NoContent();
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> DeleteSizeGroup(int id, CancellationToken cancellationToken)
    {
        try
        {
            var count = await dbContext.SizeGroups.Where(item => item.Id == id).ExecuteDeleteAsync(cancellationToken);
            return count == 0 ? NotFound() : NoContent();
        }
        catch (SqlException exception) when (exception.Number == 547)
        { return Conflict(new { message = "This size group is in use. You can deactivate it instead." }); }
    }

    public sealed record SizeGroupResponse(int Id, string Name, bool IsActive);
    public sealed record CreateSizeGroupRequest([Required, StringLength(100)] string Name);
    public sealed record UpdateSizeGroupRequest([Required, StringLength(100)] string Name, [Required] bool? IsActive);
}
