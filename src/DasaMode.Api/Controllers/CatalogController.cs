using System.ComponentModel.DataAnnotations;
using System.Linq.Expressions;
using DasaMode.Application.Interfaces;
using DasaMode.Domain.Entities;
using DasaMode.Domain.Enums;
using DasaMode.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DasaMode.Api.Controllers;

[ApiController]
[AllowAnonymous]
[Route("api/catalog")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class CatalogController(DasaModeDbContext dbContext, IImageStorageService imageStorage)
    : ControllerBase
{
    private const string CoverRoute = "CatalogProductCover";
    private static readonly Expression<Func<ProductVariant, CatalogVariant>> ProjectVariant = variant =>
        new CatalogVariant(
            variant.Id,
            variant.Price,
            variant.StockQuantity > 0,
            variant.StockQuantity > 0 ? variant.StockQuantity : 0,
            variant.Color == null ? null : new CatalogColor(variant.Color.Id, variant.Color.Name, variant.Color.HexCode),
            variant.SizeOption == null ? null : new CatalogSize(variant.SizeOption.Id, variant.SizeOption.Label));

    [HttpGet("categories")]
    public async Task<ActionResult<IReadOnlyList<CatalogCategory>>> GetCategories(CancellationToken cancellationToken)
    {
        var categories = await dbContext.Categories.AsNoTracking()
            .Where(category => category.IsActive && dbContext.Products.Any(product =>
                product.CategoryId == category.Id && product.Status == ProductStatus.Published))
            .OrderBy(category => category.SortOrder)
            .ThenBy(category => category.Name)
            .Select(category => new CatalogCategory(category.Id, category.Name, category.Slug))
            .ToListAsync(cancellationToken);

        return Ok(categories);
    }

    [HttpGet("products")]
    [ProducesResponseType<CatalogPage>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<CatalogPage>> GetProducts(
        [FromQuery] CatalogQuery request,
        CancellationToken cancellationToken)
    {
        var products = dbContext.Products.AsNoTracking()
            .Where(product => product.Status == ProductStatus.Published);

        var categories = dbContext.Categories.AsNoTracking();
        var categorySlug = request.Category?.Trim().ToLowerInvariant();
        if (!string.IsNullOrEmpty(categorySlug))
        {
            categories = categories.Where(category => category.Slug == categorySlug);
        }

        var categorizedProducts = from product in products
                                  join category in categories on product.CategoryId equals category.Id
                                  select new { Product = product, Category = category };

        var terms = (request.Search ?? string.Empty).ToUpperInvariant()
            .Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        foreach (var term in terms.Distinct())
        {
            categorizedProducts = categorizedProducts.Where(row =>
                row.Product.Name.ToUpper().Contains(term) ||
                row.Product.Slug.ToUpper().Contains(term) ||
                (row.Product.StyleCode != null && row.Product.StyleCode.ToUpper().Contains(term)) ||
                row.Category.Name.ToUpper().Contains(term) ||
                dbContext.ProductTypes.Any(type => type.Id == row.Product.ProductTypeId &&
                    type.Name.ToUpper().Contains(term)));
        }

        var covers = dbContext.ProductImages.Where(image => image.IsActive && image.IsPrimary);
        var variants = VisibleVariants();
        var catalog = from row in categorizedProducts
                      let product = row.Product
                      let category = row.Category
                      join cover in covers on product.Id equals cover.ProductId into productCovers
                      from cover in productCovers.DefaultIfEmpty()
                      orderby product.CreatedAtUtc descending, product.Id descending
                      select new
                      {
                          product.Id,
                          product.Name,
                          product.Slug,
                          product.CreatedAtUtc,
                          Category = new CatalogCategory(category.Id, category.Name, category.Slug),
                          CoverId = cover == null ? (int?)null : cover.Id,
                          CoverAltText = cover == null ? null : cover.AltText,
                          Variants = variants.Where(variant => variant.ProductId == product.Id)
                              .OrderBy(variant => variant.Color == null ? null : variant.Color.Name)
                              .ThenBy(variant => variant.SizeOption == null ? -1 : variant.SizeOption.SortOrder)
                              .ThenBy(variant => variant.Id)
                              .Select(ProjectVariant)
                              .ToList(),
                      };

        var rows = await catalog.Skip(request.Offset).Take(request.Limit + 1)
            .ToListAsync(cancellationToken);
        var items = rows.Take(request.Limit).Select(row => new CatalogProduct(
            row.Id,
            row.Name,
            row.Slug,
            DateTime.SpecifyKind(row.CreatedAtUtc, DateTimeKind.Utc),
            row.Category,
            row.CoverId is int imageId
                ? new CatalogCover(Url.RouteUrl(CoverRoute, new { productId = row.Id, imageId })!, row.CoverAltText!)
                : null,
            row.Variants)).ToArray();

        return Ok(new CatalogPage(items, rows.Count > request.Limit, "CAD"));
    }

    [HttpGet("products/{productId:int}/variants/{variantId:int}")]
    [ProducesResponseType<CatalogVariant>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<CatalogVariant>> GetVariant(
        int productId, int variantId, CancellationToken cancellationToken)
    {
        var variant = await VisibleVariants()
            .Where(variant => variant.Id == variantId && variant.ProductId == productId &&
                variant.Product.Status == ProductStatus.Published)
            .Select(ProjectVariant)
            .SingleOrDefaultAsync(cancellationToken);

        return variant is null ? NotFound() : Ok(variant);
    }

    [HttpGet("products/by-slug/{slug}")]
    public async Task<ActionResult<CatalogProductDetail>> GetProduct(string slug, CancellationToken cancellationToken)
    {
        var row = await (from product in dbContext.Products.AsNoTracking()
                         join category in dbContext.Categories.AsNoTracking() on product.CategoryId equals category.Id
                         where product.Slug == slug && product.Status == ProductStatus.Published
                         select new
                         {
                             product.Id, product.Name, product.Slug,
                             product.Explain1, product.Explain2, product.Description1, product.Description2,
                             Category = new CatalogCategory(category.Id, category.Name, category.Slug)
                         }).SingleOrDefaultAsync(cancellationToken);
        if (row is null) return NotFound();

        var variants = await VisibleVariants().Where(variant => variant.ProductId == row.Id)
            .OrderBy(variant => variant.Color == null ? null : variant.Color.Name)
            .ThenBy(variant => variant.SizeOption == null ? -1 : variant.SizeOption.SortOrder)
            .ThenBy(variant => variant.Id).Select(ProjectVariant).ToListAsync(cancellationToken);
        var images = await dbContext.ProductImages.AsNoTracking()
            .Where(image => image.ProductId == row.Id && image.IsActive)
            .OrderByDescending(image => image.IsPrimary).ThenBy(image => image.SortOrder).ThenBy(image => image.Id)
            .Select(image => new { image.Id, image.AltText, image.ColorId }).ToListAsync(cancellationToken);
        var gallery = images.Select(image => new CatalogImage(
            Url.RouteUrl(CoverRoute, new { productId = row.Id, imageId = image.Id })!,
            image.AltText, image.ColorId)).ToArray();
        return Ok(new CatalogProductDetail(row.Id, row.Name, row.Slug, row.Category,
            gallery.FirstOrDefault() is { } cover ? new CatalogCover(cover.Url, cover.AltText) : null,
            variants, gallery, row.Explain1, row.Explain2, row.Description1, row.Description2));
    }

    [HttpGet("products/{productId:int}/images/{imageId:int}/content", Name = CoverRoute)]
    [Produces("image/webp")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetCover(int productId, int imageId, CancellationToken cancellationToken)
    {
        var storageKey = await dbContext.ProductImages.AsNoTracking()
            .Where(image => image.Id == imageId && image.ProductId == productId &&
                image.IsActive && image.Product.Status == ProductStatus.Published)
            .Select(image => image.StorageKey)
            .SingleOrDefaultAsync(cancellationToken);

        if (storageKey is null)
            return NotFound();

        var stream = await imageStorage.OpenReadAsync(storageKey, cancellationToken: cancellationToken);
        if (stream is null)
            return NotFound();

        Response.Headers["X-Content-Type-Options"] = "nosniff";
        return File(stream, "image/webp", enableRangeProcessing: true);
    }

    private IQueryable<ProductVariant> VisibleVariants() => dbContext.ProductVariants.AsNoTracking()
        .Where(variant => variant.IsActive &&
            (variant.Color == null || variant.Color.IsActive) &&
            (variant.SizeOption == null || variant.SizeOption.IsActive));

    public sealed record CatalogQuery
    {
        [StringLength(200)]
        public string? Search { get; init; }

        [StringLength(100)]
        public string? Category { get; init; }

        [Range(0, int.MaxValue)]
        public int Offset { get; init; }

        [Range(1, 100)]
        public int Limit { get; init; } = 24;
    }

    public sealed record CatalogPage(IReadOnlyList<CatalogProduct> Items, bool HasMore, string Currency);
    public sealed record CatalogProduct(
        int Id,
        string Name,
        string Slug,
        DateTime CreatedAtUtc,
        CatalogCategory Category,
        CatalogCover? Cover,
        IReadOnlyList<CatalogVariant> Variants);

    public sealed record CatalogCategory(int Id, string Name, string Slug);
    public sealed record CatalogCover(string Url, string AltText);
    public sealed record CatalogImage(string Url, string AltText, int? ColorId);
    public sealed record CatalogProductDetail(
        int Id, string Name, string Slug, CatalogCategory Category, CatalogCover? Cover,
        IReadOnlyList<CatalogVariant> Variants, IReadOnlyList<CatalogImage> Images,
        string? Explain1, string? Explain2, string? Description1, string? Description2);
    public sealed record CatalogVariant(
        int Id, decimal Price, bool InStock, int AvailableQuantity, CatalogColor? Color, CatalogSize? Size);
    public sealed record CatalogColor(int Id, string Name, string? HexCode);
    public sealed record CatalogSize(int Id, string Label);
}
