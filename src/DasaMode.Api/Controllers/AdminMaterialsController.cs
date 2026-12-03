using System.ComponentModel.DataAnnotations;
using DasaMode.Domain.Entities;
using DasaMode.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace DasaMode.Api.Controllers;

[ApiController]
[Route("api/admin/materials")]
[Authorize(Roles = "Admin")]
public class AdminMaterialsController(DasaModeDbContext dbContext) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<List<MaterialResponse>>> GetMaterials(CancellationToken cancellationToken) => Ok(await dbContext.Materials.AsNoTracking().OrderBy(item => item.Name).Select(item => new MaterialResponse(item.Id, item.Name, item.IsActive)).ToListAsync(cancellationToken));

    [HttpPost]
    public async Task<ActionResult<MaterialResponse>> CreateMaterial(CreateMaterialRequest request, CancellationToken cancellationToken)
    {
        var item = new Materials { Name = request.Name.Trim(), IsActive = true }; dbContext.Materials.Add(item);
        try { await dbContext.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: 2601 or 2627 }) { return Conflict(new { message = "A material with this name already exists." }); }
        return StatusCode(201, new MaterialResponse(item.Id, item.Name, item.IsActive));
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> UpdateMaterial(int id, UpdateMaterialRequest request, CancellationToken cancellationToken)
    {
        var item = await dbContext.Materials.SingleOrDefaultAsync(item => item.Id == id, cancellationToken); if (item is null) return NotFound();
        item.Name = request.Name.Trim(); item.IsActive = request.IsActive!.Value;
        try { await dbContext.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: 2601 or 2627 }) { return Conflict(new { message = "A material with this name already exists." }); }
        return NoContent();
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> DeleteMaterial(int id, CancellationToken cancellationToken)
    {
        try { var count = await dbContext.Materials.Where(item => item.Id == id).ExecuteDeleteAsync(cancellationToken); return count == 0 ? NotFound() : NoContent(); }
        catch (SqlException exception) when (exception.Number == 547) { return Conflict(new { message = "This material is in use. You can deactivate it instead." }); }
    }

    public sealed record MaterialResponse(int Id, string Name, bool IsActive);
    public sealed record CreateMaterialRequest([Required, StringLength(100)] string Name);
    public sealed record UpdateMaterialRequest([Required, StringLength(100)] string Name, [Required] bool? IsActive);
}
