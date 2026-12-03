using System.ComponentModel.DataAnnotations;
using DasaMode.Domain.Entities;
using DasaMode.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace DasaMode.Api.Controllers;

[ApiController]
[Route("api/admin/patterns")]
[Authorize(Roles = "Admin")]
public class AdminPatternsController(DasaModeDbContext dbContext) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<List<PatternResponse>>> GetPatterns(CancellationToken cancellationToken) => Ok(await dbContext.Patterns.AsNoTracking().OrderBy(item => item.Name).Select(item => new PatternResponse(item.Id, item.Name, item.IsActive)).ToListAsync(cancellationToken));

    [HttpPost]
    public async Task<ActionResult<PatternResponse>> CreatePattern(CreatePatternRequest request, CancellationToken cancellationToken)
    {
        var item = new Patterns { Name = request.Name.Trim(), IsActive = true }; dbContext.Patterns.Add(item);
        try { await dbContext.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: 2601 or 2627 }) { return Conflict(new { message = "A pattern with this name already exists." }); }
        return StatusCode(201, new PatternResponse(item.Id, item.Name, item.IsActive));
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> UpdatePattern(int id, UpdatePatternRequest request, CancellationToken cancellationToken)
    {
        var item = await dbContext.Patterns.SingleOrDefaultAsync(item => item.Id == id, cancellationToken); if (item is null) return NotFound();
        item.Name = request.Name.Trim(); item.IsActive = request.IsActive!.Value;
        try { await dbContext.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: 2601 or 2627 }) { return Conflict(new { message = "A pattern with this name already exists." }); }
        return NoContent();
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> DeletePattern(int id, CancellationToken cancellationToken)
    {
        try { var count = await dbContext.Patterns.Where(item => item.Id == id).ExecuteDeleteAsync(cancellationToken); return count == 0 ? NotFound() : NoContent(); }
        catch (SqlException exception) when (exception.Number == 547) { return Conflict(new { message = "This pattern is in use. You can deactivate it instead." }); }
    }

    public sealed record PatternResponse(int Id, string Name, bool IsActive);
    public sealed record CreatePatternRequest([Required, StringLength(100)] string Name);
    public sealed record UpdatePatternRequest([Required, StringLength(100)] string Name, [Required] bool? IsActive);
}
