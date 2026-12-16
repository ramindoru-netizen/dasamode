using System.ComponentModel.DataAnnotations;
using System.Data;
using DasaMode.Domain.Entities;
using DasaMode.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace DasaMode.Api.Controllers;

[ApiController]
[Route("api/admin/product-variants")]
[Authorize(Roles = "Admin")]
public class AdminProductVariantsController(DasaModeDbContext dbContext) : ControllerBase
{
    private const string InvalidSizeMessage = "Choose an active size from this product's size group.";

    [HttpGet]
    public async Task<ActionResult<List<ProductVariantResponse>>> GetVariants(CancellationToken cancellationToken)
    {
        var variants = await dbContext.ProductVariants
            .AsNoTracking()
            .Include(variant => variant.Product)
            .Include(variant => variant.Color)
            .Include(variant => variant.SizeOption)
            .OrderBy(variant => variant.Product.Name)
            .ThenBy(variant => variant.Sku)
            .ToListAsync(cancellationToken);

        return Ok(variants.Select(ToResponse).ToList());
    }

    [HttpGet("lookups")]
    public async Task<ActionResult<ProductVariantLookupsResponse>> GetLookups(CancellationToken cancellationToken) => Ok(new ProductVariantLookupsResponse(
        await dbContext.Products.AsNoTracking().OrderBy(product => product.Name).Select(product => new ProductLookupResponse(product.Id, product.Name, product.StyleCode, product.SizeGroupId)).ToListAsync(cancellationToken),
        await dbContext.Colors.AsNoTracking().Where(color => color.IsActive).OrderBy(color => color.Name).Select(color => new LookupResponse(color.Id, color.Name)).ToListAsync(cancellationToken),
        await (from option in dbContext.SizeOptions.AsNoTracking()
               join sizeGroup in dbContext.SizeGroups.AsNoTracking() on option.SizeGroupId equals sizeGroup.Id
               where option.IsActive
               orderby sizeGroup.Name, option.SortOrder, option.Id
               select new SizeOptionLookupResponse(option.Id, option.Label, option.SizeGroupId, sizeGroup.Name)).ToListAsync(cancellationToken)));

    [HttpPost]
    public async Task<ActionResult<ProductVariantResponse>> CreateVariant(ProductVariantRequest request, CancellationToken cancellationToken)
    {
        var variant = new ProductVariant();
        try
        {
            await using var transaction = await dbContext.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
            if (!await IsSizeAllowed(request, cancellationToken))
                return BadRequest(new { message = InvalidSizeMessage });

            if (await CombinationExists(request, null, cancellationToken))
                return Conflict(new { message = "This product already has a variant with the selected color and size." });

            Apply(variant, request);
            dbContext.ProductVariants.Add(variant);
            await dbContext.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: 2601 or 2627 })
        { return Conflict(new { message = "A variant with this SKU or product, color, and size combination already exists." }); }
        catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: 547 })
        { return BadRequest(new { message = "One or more selected values are invalid." }); }
        catch (Exception exception) when (exception is SqlException { Number: 1205 }
            or DbUpdateException { InnerException: SqlException { Number: 1205 } })
        { return VariantWriteConflict(); }

        await dbContext.Entry(variant).Reference(item => item.Product).LoadAsync(cancellationToken);
        if (variant.ColorId is not null) await dbContext.Entry(variant).Reference(item => item.Color).LoadAsync(cancellationToken);
        if (variant.SizeOptionId is not null) await dbContext.Entry(variant).Reference(item => item.SizeOption).LoadAsync(cancellationToken);
        return StatusCode(201, ToResponse(variant));
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> UpdateVariant(int id, ProductVariantRequest request, CancellationToken cancellationToken)
    {
        try
        {
            await using var transaction = await dbContext.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
            var variant = await dbContext.ProductVariants.SingleOrDefaultAsync(item => item.Id == id, cancellationToken);
            if (variant is null) return NotFound();

            // Keep an existing size association editable, even if the size or group has since changed.
            if ((variant.ProductId != request.ProductId || variant.SizeOptionId != request.SizeOptionId)
                && !await IsSizeAllowed(request, cancellationToken))
                return BadRequest(new { message = InvalidSizeMessage });

            if (await CombinationExists(request, id, cancellationToken))
                return Conflict(new { message = "This product already has a variant with the selected color and size." });

            Apply(variant, request);
            await dbContext.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: 2601 or 2627 })
        { return Conflict(new { message = "A variant with this SKU or product, color, and size combination already exists." }); }
        catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: 547 })
        { return BadRequest(new { message = "One or more selected values are invalid." }); }
        catch (Exception exception) when (exception is SqlException { Number: 1205 }
            or DbUpdateException { InnerException: SqlException { Number: 1205 } })
        { return VariantWriteConflict(); }
        return NoContent();
    }

    private ConflictObjectResult VariantWriteConflict() =>
        Conflict(new { message = "The product or its variants were updated concurrently. Refresh and try again." });

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> DeleteVariant(int id, CancellationToken cancellationToken)
    {
        var count = await dbContext.ProductVariants.Where(variant => variant.Id == id).ExecuteDeleteAsync(cancellationToken);
        return count == 0 ? NotFound() : NoContent();
    }

    private static void Apply(ProductVariant variant, ProductVariantRequest request)
    {
        variant.ProductId = request.ProductId;
        variant.ColorId = request.ColorId;
        variant.SizeOptionId = request.SizeOptionId;
        variant.Sku = request.Sku.Trim();
        variant.Price = request.Price;
        variant.StockQuantity = request.StockQuantity;
        variant.IsActive = request.IsActive;
    }

    private async Task<bool> CombinationExists(ProductVariantRequest request, int? excludedId, CancellationToken cancellationToken) =>
        await dbContext.ProductVariants.AnyAsync(variant =>
            variant.ProductId == request.ProductId &&
            variant.ColorId == request.ColorId &&
            variant.SizeOptionId == request.SizeOptionId &&
            (!excludedId.HasValue || variant.Id != excludedId.Value), cancellationToken);

    private Task<bool> IsSizeAllowed(ProductVariantRequest request, CancellationToken cancellationToken)
    {
        if (request.SizeOptionId is not int sizeOptionId) return Task.FromResult(true);

        return (from product in dbContext.Products
                join size in dbContext.SizeOptions on product.SizeGroupId equals (int?)size.SizeGroupId
                where product.Id == request.ProductId && size.Id == sizeOptionId && size.IsActive
                select size.Id).AnyAsync(cancellationToken);
    }

    private static ProductVariantResponse ToResponse(ProductVariant variant) => new(
        variant.Id, variant.ProductId, variant.Product?.Name ?? string.Empty, variant.ColorId,
        variant.Color?.Name ?? string.Empty, variant.SizeOptionId, variant.SizeOption?.Label ?? string.Empty,
        variant.Sku, variant.Price, variant.StockQuantity, variant.IsActive);

    public sealed record LookupResponse(int Id, string Name);
    public sealed record ProductLookupResponse(int Id, string Name, string? StyleCode, int? SizeGroupId);
    public sealed record SizeOptionLookupResponse(int Id, string Name, int SizeGroupId, string SizeGroupName);
    public sealed record ProductVariantLookupsResponse(List<ProductLookupResponse> Products, List<LookupResponse> Colors, List<SizeOptionLookupResponse> SizeOptions);
    public sealed record ProductVariantResponse(int Id, int ProductId, string ProductName, int? ColorId, string ColorName, int? SizeOptionId, string SizeOptionName, string Sku, decimal Price, int StockQuantity, bool IsActive);
    public sealed record ProductVariantRequest([Range(1, int.MaxValue)] int ProductId, int? ColorId, int? SizeOptionId, [Required, StringLength(100)] string Sku, [Range(typeof(decimal), "0", "9999999999999999")] decimal Price, [Range(0, int.MaxValue)] int StockQuantity, bool IsActive = true);
}
