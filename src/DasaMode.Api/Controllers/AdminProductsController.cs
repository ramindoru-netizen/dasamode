using System.ComponentModel.DataAnnotations;
using System.Data;
using System.Linq.Expressions;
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

        return Ok(products.Select(product => ToResponse(product,
            categoryNames.GetValueOrDefault(product.CategoryId, string.Empty),
            productTypeNames.GetValueOrDefault(product.ProductTypeId, string.Empty),
            departmentIds.GetValueOrDefault(product.Id))).ToList());
    }

    [HttpGet("page")]
    public async Task<ActionResult<ProductPageResponse>> GetProductPage(
        [FromQuery] ProductPageQuery request, CancellationToken cancellationToken)
    {
        var products = dbContext.Products.AsNoTracking();
        var search = request.Search?.Trim().ToUpperInvariant();
        if (!string.IsNullOrEmpty(search))
        {
            products = products.Where(product => product.Name.ToUpper().Contains(search) ||
                product.Slug.ToUpper().Contains(search) ||
                (product.StyleCode != null && product.StyleCode.ToUpper().Contains(search)));
        }

        products = request.Completion switch
        {
            ProductCompletion.Complete => products.Where(p => p.ProductVariants.Any() && p.ProductImages.Any()),
            ProductCompletion.Incomplete => products.Where(p => !p.ProductVariants.Any() || !p.ProductImages.Any()),
            ProductCompletion.MissingVariants => products.Where(p => !p.ProductVariants.Any()),
            ProductCompletion.MissingImages => products.Where(p => !p.ProductImages.Any()),
            ProductCompletion.MissingBoth => products.Where(p => !p.ProductVariants.Any() && !p.ProductImages.Any()),
            _ => products,
        };

        var totalCount = await products.CountAsync(cancellationToken);
        var lastPage = Math.Max(1, (totalCount - 1) / request.PageSize + 1);
        var page = Math.Min(request.Page, lastPage);
        var rows = from product in products
                   join category in dbContext.Categories on product.CategoryId equals category.Id
                   join productType in dbContext.ProductTypes on product.ProductTypeId equals productType.Id
                   select new
                   {
                       Product = product,
                       CategoryName = category.Name,
                       ProductTypeName = productType.Name,
                       DepartmentId = product.ProductDepartments.OrderBy(link => link.DepartmentId)
                           .Select(link => (int?)link.DepartmentId).FirstOrDefault(),
                       DepartmentName = product.ProductDepartments.OrderBy(link => link.DepartmentId)
                           .Select(link => link.Department.Name).FirstOrDefault(),
                       SizeGroupName = dbContext.SizeGroups.Where(sizeGroup => sizeGroup.Id == product.SizeGroupId)
                           .Select(sizeGroup => sizeGroup.Name).FirstOrDefault(),
                       VariantCount = product.ProductVariants.Count,
                       SizedVariantCount = product.ProductVariants.Count(variant => variant.SizeOptionId != null),
                       ImageCount = product.ProductImages.Count,
                   };

        var sorted = request.SortBy switch
        {
            ProductSort.StyleCode => Order(rows, row => row.Product.StyleCode, request.Descending),
            ProductSort.Category => Order(rows, row => row.CategoryName, request.Descending),
            ProductSort.ProductType => Order(rows, row => row.ProductTypeName, request.Descending),
            ProductSort.Department => Order(rows, row => row.DepartmentName, request.Descending),
            ProductSort.Status => Order(rows, row => row.Product.Status, request.Descending),
            ProductSort.Variants => Order(rows, row => row.VariantCount, request.Descending),
            ProductSort.Images => Order(rows, row => row.ImageCount, request.Descending),
            _ => Order(rows, row => row.Product.Name, request.Descending),
        };

        var results = await sorted.ThenBy(row => row.Product.Id)
            .Skip((page - 1) * request.PageSize)
            .Take(request.PageSize)
            .ToListAsync(cancellationToken);
        var items = results.Select(row => new ProductListItem(
            ToResponse(row.Product, row.CategoryName, row.ProductTypeName, row.DepartmentId),
            row.DepartmentName, row.VariantCount, row.ImageCount, row.SizeGroupName, row.SizedVariantCount)).ToList();
        return Ok(new ProductPageResponse(items, page, request.PageSize, totalCount));
    }

    private static IOrderedQueryable<T> Order<T, TKey>(IQueryable<T> rows,
        Expression<Func<T, TKey>> key, bool descending) => descending ? rows.OrderByDescending(key) : rows.OrderBy(key);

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
        return StatusCode(201, ToResponse(item, string.Empty, string.Empty, request.DepartmentId));
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> UpdateProduct(int id, ProductRequest request, CancellationToken cancellationToken)
    {
        try
        {
            // Keep the size check and update atomic with variant size assignments.
            await using var transaction = await dbContext.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
            var item = await dbContext.Products.SingleOrDefaultAsync(product => product.Id == id, cancellationToken);
            if (item is null) return NotFound();

            if (request.SizeGroupId != item.SizeGroupId && await dbContext.ProductVariants.AnyAsync(
                variant => variant.ProductId == id && variant.SizeOptionId != null, cancellationToken))
            {
                return Conflict(new { message = "Size Group is locked because this product has variants with saved sizes." });
            }

            Apply(item, request, item.CreatedAtUtc, DateTime.UtcNow);
            var department = await dbContext.ProductDepartments.SingleOrDefaultAsync(link => link.ProductId == id, cancellationToken);
            if (department is null) dbContext.ProductDepartments.Add(new ProductDepartment { ProductId = id, DepartmentId = request.DepartmentId });
            else if (department.DepartmentId != request.DepartmentId)
            {
                dbContext.ProductDepartments.Remove(department);
                dbContext.ProductDepartments.Add(new ProductDepartment { ProductId = id, DepartmentId = request.DepartmentId });
            }
            await dbContext.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: 2601 or 2627 })
        { return Conflict(new { message = "A product with this slug already exists." }); }
        catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: 547 })
        { return BadRequest(new { message = "One or more selected lookup values are invalid." }); }
        catch (Exception exception) when (exception is SqlException { Number: 1205 }
            or DbUpdateException { InnerException: SqlException { Number: 1205 } })
        { return Conflict(new { message = "The product or its variants were updated concurrently. Refresh and try again." }); }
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
    private static ProductResponse ToResponse(Product item, string categoryName, string productTypeName, int? departmentId) =>
        new(item.Id, item.Name, item.StyleCode, item.Slug, item.CategoryId, categoryName, item.ProductTypeId, productTypeName, departmentId, item.SizeGroupId, item.GarmentStyleId, item.PatternId, item.MaterialId, item.ClosureTypeId, item.NecklineCollarId, item.SleeveStyleId, item.SeasonId, item.OccasionId, item.Explain1, item.Explain2, item.Description1, item.Description2, item.Status, item.CreatedAtUtc, item.UpdatedAtUtc);

    public enum ProductSort { Name, StyleCode, Category, ProductType, Department, Status, Variants, Images }
    public enum ProductCompletion { All, Complete, Incomplete, MissingVariants, MissingImages, MissingBoth }

    public sealed class ProductPageQuery
    {
        [StringLength(200)] public string? Search { get; set; }
        public ProductCompletion Completion { get; set; }
        public ProductSort SortBy { get; set; }
        public bool Descending { get; set; }
        [Range(1, int.MaxValue)] public int Page { get; set; } = 1;
        [Range(1, 100)] public int PageSize { get; set; } = 10;
    }

    public sealed record ProductListItem(ProductResponse Product, string? DepartmentName, int VariantCount,
        int ImageCount, string? SizeGroupName, int SizedVariantCount);
    public sealed record ProductPageResponse(List<ProductListItem> Items, int Page, int PageSize, int TotalCount);

    public sealed record LookupResponse(int Id, string Name);
    public sealed record ProductLookupsResponse(List<LookupResponse> Categories, List<LookupResponse> ProductTypes, List<LookupResponse> Departments, List<LookupResponse> SizeGroups, List<LookupResponse> GarmentStyles, List<LookupResponse> Patterns, List<LookupResponse> Materials, List<LookupResponse> ClosureTypes, List<LookupResponse> NecklinesCollars, List<LookupResponse> SleeveStyles, List<LookupResponse> Seasons, List<LookupResponse> Occasions);
    public sealed record ProductResponse(int Id, string Name, string? StyleCode, string Slug, int CategoryId, string CategoryName, int ProductTypeId, string ProductTypeName, int? DepartmentId, int? SizeGroupId, int? GarmentStyleId, int? PatternId, int? MaterialId, int? ClosureTypeId, int? NecklineCollarId, int? SleeveStyleId, int? SeasonId, int? OccasionId, string? Explain1, string? Explain2, string? Description1, string? Description2, ProductStatus Status, DateTime CreatedAtUtc, DateTime UpdatedAtUtc);
    public sealed record ProductRequest([Required, StringLength(200)] string Name, [StringLength(100)] string? StyleCode, [Required, StringLength(200)] string Slug, [Range(1, int.MaxValue)] int CategoryId, [Range(1, int.MaxValue)] int ProductTypeId, [Range(1, int.MaxValue)] int DepartmentId, int? SizeGroupId, int? GarmentStyleId, int? PatternId, int? MaterialId, int? ClosureTypeId, int? NecklineCollarId, int? SleeveStyleId, int? SeasonId, int? OccasionId, [StringLength(500)] string? Explain1, [StringLength(500)] string? Explain2, [StringLength(2000)] string? Description1, [StringLength(2000)] string? Description2, ProductStatus Status);
}
