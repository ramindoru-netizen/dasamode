using System.ComponentModel.DataAnnotations;
using DasaMode.Domain.Entities;
using DasaMode.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace DasaMode.Api.Controllers;

[ApiController]
[Route("api/admin/garment-styles")]
[Authorize(Roles = "Admin")]
public class AdminGarmentStylesController(DasaModeDbContext dbContext) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<List<GarmentStyleResponse>>> GetGarmentStyles(CancellationToken cancellationToken) => Ok(await dbContext.GarmentStyles.AsNoTracking().OrderBy(item => item.Name).Select(item => new GarmentStyleResponse(item.Id, item.Name, item.IsActive)).ToListAsync(cancellationToken));

    [HttpPost]
    public async Task<ActionResult<GarmentStyleResponse>> CreateGarmentStyle(CreateGarmentStyleRequest request, CancellationToken cancellationToken)
    {
        var item = new GarmentStyles { Name = request.Name.Trim(), IsActive = true }; dbContext.GarmentStyles.Add(item);
        try { await dbContext.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: 2601 or 2627 }) { return Conflict(new { message = "A garment style with this name already exists." }); }
        return StatusCode(201, new GarmentStyleResponse(item.Id, item.Name, item.IsActive));
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> UpdateGarmentStyle(int id, UpdateGarmentStyleRequest request, CancellationToken cancellationToken)
    {
        var item = await dbContext.GarmentStyles.SingleOrDefaultAsync(item => item.Id == id, cancellationToken); if (item is null) return NotFound();
        item.Name = request.Name.Trim(); item.IsActive = request.IsActive!.Value;
        try { await dbContext.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: 2601 or 2627 }) { return Conflict(new { message = "A garment style with this name already exists." }); }
        return NoContent();
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> DeleteGarmentStyle(int id, CancellationToken cancellationToken)
    {
        try { var count = await dbContext.GarmentStyles.Where(item => item.Id == id).ExecuteDeleteAsync(cancellationToken); return count == 0 ? NotFound() : NoContent(); }
        catch (SqlException exception) when (exception.Number == 547) { return Conflict(new { message = "This garment style is in use. You can deactivate it instead." }); }
    }

    public sealed record GarmentStyleResponse(int Id, string Name, bool IsActive);
    public sealed record CreateGarmentStyleRequest([Required, StringLength(100)] string Name);
    public sealed record UpdateGarmentStyleRequest([Required, StringLength(100)] string Name, [Required] bool? IsActive);
}
