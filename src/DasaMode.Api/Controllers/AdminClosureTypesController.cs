using System.ComponentModel.DataAnnotations;
using DasaMode.Domain.Entities;
using DasaMode.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace DasaMode.Api.Controllers;

[ApiController]
[Route("api/admin/closure-types")]
[Authorize(Roles = "Admin")]
public class AdminClosureTypesController(DasaModeDbContext dbContext) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<List<ClosureTypeResponse>>> GetClosureTypes(CancellationToken cancellationToken) => Ok(await dbContext.ClosureTypes.AsNoTracking().OrderBy(item => item.Name).Select(item => new ClosureTypeResponse(item.Id, item.Name, item.IsActive)).ToListAsync(cancellationToken));

    [HttpPost]
    public async Task<ActionResult<ClosureTypeResponse>> CreateClosureType(CreateClosureTypeRequest request, CancellationToken cancellationToken)
    {
        var item = new ClosureTypes { Name = request.Name.Trim(), IsActive = true }; dbContext.ClosureTypes.Add(item);
        try { await dbContext.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: 2601 or 2627 }) { return Conflict(new { message = "A closure type with this name already exists." }); }
        return StatusCode(201, new ClosureTypeResponse(item.Id, item.Name, item.IsActive));
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> UpdateClosureType(int id, UpdateClosureTypeRequest request, CancellationToken cancellationToken)
    {
        var item = await dbContext.ClosureTypes.SingleOrDefaultAsync(item => item.Id == id, cancellationToken); if (item is null) return NotFound();
        item.Name = request.Name.Trim(); item.IsActive = request.IsActive!.Value;
        try { await dbContext.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: 2601 or 2627 }) { return Conflict(new { message = "A closure type with this name already exists." }); }
        return NoContent();
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> DeleteClosureType(int id, CancellationToken cancellationToken)
    {
        try { var count = await dbContext.ClosureTypes.Where(item => item.Id == id).ExecuteDeleteAsync(cancellationToken); return count == 0 ? NotFound() : NoContent(); }
        catch (SqlException exception) when (exception.Number == 547) { return Conflict(new { message = "This closure type is in use. You can deactivate it instead." }); }
    }

    public sealed record ClosureTypeResponse(int Id, string Name, bool IsActive);
    public sealed record CreateClosureTypeRequest([Required, StringLength(100)] string Name);
    public sealed record UpdateClosureTypeRequest([Required, StringLength(100)] string Name, [Required] bool? IsActive);
}
