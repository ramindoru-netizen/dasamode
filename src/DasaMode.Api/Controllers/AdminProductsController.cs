using System.ComponentModel.DataAnnotations;
using DasaMode.Domain.Entities;
using DasaMode.Domain.Enums;
using DasaMode.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace DasaMode.Api.Controllers;

[ApiController]
[Route("api/admin/products")]
[Authorize(Roles = "Admin")]
public class AdminProductsController(DasaModeDbContext dbContext) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<List<ProductResponse>>> GetProducts(CancellationToken cancellationToken)
    {
        var products = await dbContext.Products.AsNoTracking().OrderBy(product => product.Name).ToListAsync(cancellationToken);
        var categoryNames = await dbContext.Categories.AsNoTracking().ToDictionaryAsync(item => item.Id, item => item.Name, cancellationToken);
        var productTypeNames = await dbContext.ProductTypes.AsNoTracking().ToDictionaryAsync(item => item.Id, item => item.Name, cancellationToken);
        var departmentIds = await dbContext.ProductDepartments.AsNoTracking().GroupBy(item => item.ProductId).ToDictionaryAsync(group => group.Key, group => group.Select(item => item.DepartmentId).First(), cancellationToken);

        return Ok(products.Select(product => ToResponse(product, categoryNames, productTypeNames, departmentIds.GetValueOrDefault(product.Id))).ToList());
    }

    [HttpGet("lookups")]
    public async Task<ActionResult<ProductLookupsResponse>> GetLookups(CancellationToken cancellationToken) => Ok(new ProductLookupsResponse(
        await dbContext.Categories.AsNoTracking().Where(item => item.IsActive).OrderBy(item => item.Name).Select(item => new LookupResponse(item.Id, item.Name)).ToListAsync(cancellationToken),
        await dbContext.ProductTypes.AsNoTracking().Where(item => item.IsActive).OrderBy(item => item.Name).Select(item => new LookupResponse(item.Id, item.Name)).ToListAsync(cancellationToken),
        await dbContext.Departments.AsNoTracking().Where(item => item.IsActive).OrderBy(item => item.Name).Select(item => new LookupResponse(item.Id, item.Name)).ToListAsync(cancellationToken),
        await dbContext.SizeGroups.AsNoTracking().Where(item => item.IsActive).OrderBy(item => item.Name).Select(item => new LookupResponse(item.Id, item.Name)).ToListAsync(cancellationToken),
        await dbContext.GarmentStyles.AsNoTracking().Where(item => item.IsActive).OrderBy(item => item.Name).Select(item => new LookupResponse(item.Id, item.Name)).ToListAsync(cancellationToken),
        await dbContext.Patterns.AsNoTracking().Where(item => item.IsActive).OrderBy(item => item.Name).Select(item => new LookupResponse(item.Id, item.Name)).ToListAsync(cancellationToken),
        await dbContext.Materials.AsNoTracking().Where(item => item.IsActive).OrderBy(item => item.Name).Select(item => new LookupResponse(item.Id, item.Name)).ToListAsync(cancellationToken),
        await dbContext.ClosureTypes.AsNoTracking().Where(item => item.IsActive).OrderBy(item => item.Name).Select(item => new LookupResponse(item.Id, item.Name)).ToListAsync(cancellationToken),
        await dbContext.NecklinesCollars.AsNoTracking().Where(item => item.IsActive).OrderBy(item => item.Name).Select(item => new LookupResponse(item.Id, item.Name)).ToListAsync(cancellationToken),
        await dbContext.SleeveStyles.AsNoTracking().Where(item => item.IsActive).OrderBy(item => item.Name).Select(item => new LookupResponse(item.Id, item.Name)).ToListAsync(cancellationToken),
        await dbContext.Seasons.AsNoTracking().Where(item => item.IsActive).OrderBy(item => item.Name).Select(item => new LookupResponse(item.Id, item.Name)).ToListAsync(cancellationToken),
        await dbContext.Occasions.AsNoTracking().Where(item => item.IsActive).OrderBy(item => item.Name).Select(item => new LookupResponse(item.Id, item.Name)).ToListAsync(cancellationToken)));

    [HttpPost]
    public async Task<ActionResult<ProductResponse>> CreateProduct(ProductRequest request, CancellationToken cancellationToken)
    {
        var now = DateTime.UtcNow;
        var item = new Product();
        Apply(item, request, now, now);
        dbContext.Products.Add(item);
        dbContext.ProductDepartments.Add(new ProductDepartment { Product = item, DepartmentId = request.DepartmentId });
        try { await dbContext.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: 2601 or 2627 })
        { return Conflict(new { message = "A product with this slug already exists." }); }
        catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: 547 })
        { return BadRequest(new { message = "One or more selected lookup values are invalid." }); }
        return StatusCode(201, ToResponse(item, new Dictionary<int, string>(), new Dictionary<int, string>(), request.DepartmentId));
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> UpdateProduct(int id, ProductRequest request, CancellationToken cancellationToken)
    {
        var item = await dbContext.Products.SingleOrDefaultAsync(product => product.Id == id, cancellationToken);
        if (item is null) return NotFound();
        Apply(item, request, item.CreatedAtUtc, DateTime.UtcNow);
        var department = await dbContext.ProductDepartments.SingleOrDefaultAsync(link => link.ProductId == id, cancellationToken);
        if (department is null) dbContext.ProductDepartments.Add(new ProductDepartment { ProductId = id, DepartmentId = request.DepartmentId });
        else if (department.DepartmentId != request.DepartmentId)
        {
            dbContext.ProductDepartments.Remove(department);
            dbContext.ProductDepartments.Add(new ProductDepartment { ProductId = id, DepartmentId = request.DepartmentId });
        }
        try { await dbContext.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: 2601 or 2627 })
        { return Conflict(new { message = "A product with this slug already exists." }); }
        catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: 547 })
        { return BadRequest(new { message = "One or more selected lookup values are invalid." }); }
        return NoContent();
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> DeleteProduct(int id, CancellationToken cancellationToken)
    {
        await dbContext.ProductDepartments.Where(link => link.ProductId == id).ExecuteDeleteAsync(cancellationToken);
        var count = await dbContext.Products.Where(product => product.Id == id).ExecuteDeleteAsync(cancellationToken);
        return count == 0 ? NotFound() : NoContent();
    }

    private static void Apply(Product item, ProductRequest request, DateTime createdAtUtc, DateTime updatedAtUtc)
    {
        item.Name = request.Name.Trim(); item.StyleCode = Clean(request.StyleCode); item.Slug = request.Slug.Trim().ToLowerInvariant();
        item.CategoryId = request.CategoryId; item.ProductTypeId = request.ProductTypeId; item.SizeGroupId = request.SizeGroupId;
        item.GarmentStyleId = request.GarmentStyleId; item.PatternId = request.PatternId; item.MaterialId = request.MaterialId; item.ClosureTypeId = request.ClosureTypeId;
        item.NecklineCollarId = request.NecklineCollarId; item.SleeveStyleId = request.SleeveStyleId; item.SeasonId = request.SeasonId; item.OccasionId = request.OccasionId;
        item.Explain1 = Clean(request.Explain1); item.Explain2 = Clean(request.Explain2); item.Description1 = Clean(request.Description1); item.Description2 = Clean(request.Description2);
        item.Status = request.Status; item.CreatedAtUtc = createdAtUtc; item.UpdatedAtUtc = updatedAtUtc;
    }

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    private static ProductResponse ToResponse(Product item, IReadOnlyDictionary<int, string> categories, IReadOnlyDictionary<int, string> productTypes, int? departmentId) =>
        new(item.Id, item.Name, item.StyleCode, item.Slug, item.CategoryId, categories.GetValueOrDefault(item.CategoryId, string.Empty), item.ProductTypeId, productTypes.GetValueOrDefault(item.ProductTypeId, string.Empty), departmentId, item.SizeGroupId, item.GarmentStyleId, item.PatternId, item.MaterialId, item.ClosureTypeId, item.NecklineCollarId, item.SleeveStyleId, item.SeasonId, item.OccasionId, item.Explain1, item.Explain2, item.Description1, item.Description2, item.Status, item.CreatedAtUtc, item.UpdatedAtUtc);

    public sealed record LookupResponse(int Id, string Name);
    public sealed record ProductLookupsResponse(List<LookupResponse> Categories, List<LookupResponse> ProductTypes, List<LookupResponse> Departments, List<LookupResponse> SizeGroups, List<LookupResponse> GarmentStyles, List<LookupResponse> Patterns, List<LookupResponse> Materials, List<LookupResponse> ClosureTypes, List<LookupResponse> NecklinesCollars, List<LookupResponse> SleeveStyles, List<LookupResponse> Seasons, List<LookupResponse> Occasions);
    public sealed record ProductResponse(int Id, string Name, string? StyleCode, string Slug, int CategoryId, string CategoryName, int ProductTypeId, string ProductTypeName, int? DepartmentId, int? SizeGroupId, int? GarmentStyleId, int? PatternId, int? MaterialId, int? ClosureTypeId, int? NecklineCollarId, int? SleeveStyleId, int? SeasonId, int? OccasionId, string? Explain1, string? Explain2, string? Description1, string? Description2, ProductStatus Status, DateTime CreatedAtUtc, DateTime UpdatedAtUtc);
    public sealed record ProductRequest([Required, StringLength(200)] string Name, [StringLength(100)] string? StyleCode, [Required, StringLength(200)] string Slug, [Range(1, int.MaxValue)] int CategoryId, [Range(1, int.MaxValue)] int ProductTypeId, [Range(1, int.MaxValue)] int DepartmentId, int? SizeGroupId, int? GarmentStyleId, int? PatternId, int? MaterialId, int? ClosureTypeId, int? NecklineCollarId, int? SleeveStyleId, int? SeasonId, int? OccasionId, [StringLength(500)] string? Explain1, [StringLength(500)] string? Explain2, [StringLength(2000)] string? Description1, [StringLength(2000)] string? Description2, ProductStatus Status);
}
