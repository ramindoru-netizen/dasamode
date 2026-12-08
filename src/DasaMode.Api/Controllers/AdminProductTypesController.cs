using System.ComponentModel.DataAnnotations;
using DasaMode.Domain.Entities;
using DasaMode.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace DasaMode.Api.Controllers;

[ApiController]
[Route("api/admin/product-types")]
[Authorize(Roles = "Admin")]
public class AdminProductTypesController(DasaModeDbContext dbContext) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<List<ProductTypeResponse>>> GetProductTypes(CancellationToken cancellationToken) => Ok(await dbContext.ProductTypes.AsNoTracking().OrderBy(item => item.SortOrder).ThenBy(item => item.Name).Select(item => new ProductTypeResponse(item.Id, item.Name, item.SortOrder, item.IsActive)).ToListAsync(cancellationToken));

    [HttpPost]
    public async Task<ActionResult<ProductTypeResponse>> CreateProductType(ProductTypeRequest request, CancellationToken cancellationToken)
    {
        var item = new ProductType { Name = request.Name.Trim(), SortOrder = request.SortOrder, IsActive = true };
        dbContext.ProductTypes.Add(item);
        try { await dbContext.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: 2601 or 2627 }) { return Conflict(new { message = "A product type with this name already exists." }); }
        return StatusCode(201, new ProductTypeResponse(item.Id, item.Name, item.SortOrder, item.IsActive));
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> UpdateProductType(int id, ProductTypeRequest request, CancellationToken cancellationToken)
    {
        var item = await dbContext.ProductTypes.SingleOrDefaultAsync(item => item.Id == id, cancellationToken);
        if (item is null) return NotFound();
        item.Name = request.Name.Trim(); item.SortOrder = request.SortOrder; item.IsActive = request.IsActive!.Value;
        try { await dbContext.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: 2601 or 2627 }) { return Conflict(new { message = "A product type with this name already exists." }); }
        return NoContent();
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> DeleteProductType(int id, CancellationToken cancellationToken)
    {
        try { var count = await dbContext.ProductTypes.Where(item => item.Id == id).ExecuteDeleteAsync(cancellationToken); return count == 0 ? NotFound() : NoContent(); }
        catch (SqlException exception) when (exception.Number == 547) { return Conflict(new { message = "This product type is in use. Deactivate it instead." }); }
    }

    public sealed record ProductTypeResponse(int Id, string Name, int SortOrder, bool IsActive);
    public sealed record ProductTypeRequest([Required, StringLength(100)] string Name, int SortOrder, [Required] bool? IsActive);
}
