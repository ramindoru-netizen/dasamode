using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.Data;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using DasaMode.Application.DTOs;
using DasaMode.Application.Interfaces;
using DasaMode.Domain.Entities;
using DasaMode.Domain.Enums;
using DasaMode.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace DasaMode.Api.Controllers;

[ApiController]
[Route("api/admin/products/{productId:int}/images")]
[Authorize(Policy = "Products.View")]
public sealed class AdminProductImagesController : ControllerBase
{
    private const long MaxFileBytes = 10 * 1024 * 1024;
    private const int MaxFilesPerRequest = 4;
    private const long MaxUploadRequestBytes = 42 * 1024 * 1024;
    private const string WriteHeader = "X-DasaMode-Request";

    private readonly DasaModeDbContext _db;
    private readonly IImageStorageService _storage;
    private readonly ILogger<AdminProductImagesController> _logger;

    public AdminProductImagesController(
        DasaModeDbContext db,
        IImageStorageService storage,
        ILogger<AdminProductImagesController> logger)
    {
        _db = db;
        _storage = storage;
        _logger = logger;
    }

    [HttpGet]
    public async Task<IActionResult> GetImages(int productId, CancellationToken ct)
    {
        if (!await ProductExistsAsync(productId, ct))
            return NotFound(new { message = "The product was not found." });

        var images = await _db.ProductImages
            .AsNoTracking()
            .Include(x => x.Color)
            .Where(x => x.ProductId == productId)
            .OrderBy(x => x.SortOrder)
            .ThenBy(x => x.Id)
            .ToListAsync(ct);

        return Ok(images.Select(ToDto).ToArray());
    }

    [HttpGet("limit")]
    public async Task<IActionResult> GetLimit(int productId, CancellationToken ct)
    {
        var limit = await GetImageLimitAsync(productId, ct);
        return limit.HasValue
            ? Ok(new { imageLimit = limit.Value })
            : NotFound(new { message = "The product was not found." });
    }

    [HttpPut("limit")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> UpdateLimit(
        int productId,
        [FromBody] UpdateProductImageLimitRequest request,
        [FromHeader(Name = WriteHeader)] string? writeHeader,
        CancellationToken ct)
    {
        if (writeHeader != "1")
            return WriteHeaderRequired();

        return await InTransactionAsync(async () =>
        {
            var product = await _db.Products.SingleOrDefaultAsync(x => x.Id == productId, ct);
            if (product is null)
                return NotFound(new { message = "The product was not found." });

            var imageCount = await _db.ProductImages.CountAsync(x => x.ProductId == productId, ct);
            if (request.ImageLimit < imageCount)
                return Conflict(new { message = $"This product already has {imageCount} photos. Remove photos before lowering its limit." });

            product.ImageLimit = request.ImageLimit;
            await _db.SaveChangesAsync(ct);
            return NoContent();
        }, ct);
    }

    // Only colors that actually belong to the product's variants are offered.
    [HttpGet("colors")]
    public async Task<IActionResult> GetColors(int productId, CancellationToken ct)
    {
        if (!await ProductExistsAsync(productId, ct))
            return NotFound(new { message = "The product was not found." });

        var colors = await _db.Colors
            .AsNoTracking()
            .Where(color => _db.ProductVariants.Any(variant =>
                variant.ProductId == productId && variant.ColorId == color.Id))
            .OrderBy(x => x.Name)
            .Select(x => new { x.Id, x.Name, x.HexCode })
            .ToListAsync(ct);

        return Ok(colors);
    }

    // Image data remains outside wwwroot. Serve it only after authorization.
    [HttpGet("{imageId:int}/content")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> GetContent(
        int productId, int imageId, [FromQuery] bool thumbnail = false,
        CancellationToken ct = default)
    {
        var image = await _db.ProductImages.AsNoTracking()
            .SingleOrDefaultAsync(x => x.ProductId == productId && x.Id == imageId, ct);

        if (image is null)
            return NotFound();

        var stream = await _storage.OpenReadAsync(image.StorageKey, thumbnail, ct);
        if (stream is null)
            return NotFound();

        Response.Headers["X-Content-Type-Options"] = "nosniff";
        return File(stream, "image/webp", enableRangeProcessing: true);
    }

    [HttpPost]
    [Authorize(Policy = "Products.Create")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(MaxUploadRequestBytes)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxFileBytes)]
    public async Task<IActionResult> Upload(
        int productId,
        [FromForm] UploadProductImagesRequest request,
        [FromHeader(Name = WriteHeader)] string? writeHeader,
        CancellationToken ct)
    {
        if (writeHeader != "1")
            return WriteHeaderRequired();

        if (request.Files is null || request.Files.Count is < 1 or > MaxFilesPerRequest)
            return BadRequest(new { message = "Choose between 1 and 4 images per upload." });

        if (request.Files.Any(file => file.Length <= 0 || file.Length > MaxFileBytes))
            return BadRequest(new { message = "Each image must be nonempty and no larger than 10 MB." });

        var initialLimit = await GetImageLimitAsync(productId, ct);
        if (!initialLimit.HasValue)
            return NotFound(new { message = "The product was not found." });

        var initialCount = await _db.ProductImages.CountAsync(x => x.ProductId == productId, ct);
        if (request.Files.Count > initialLimit.Value - initialCount)
            return ImageLimitExceeded(initialLimit.Value, initialCount);

        if (!await ColorBelongsToProductAsync(productId, request.ColorId, ct))
            return BadRequest(new { message = "The selected color does not belong to this product." });

        var stored = new List<StoredProductImage>();
        bool commitAttempted = false;
        bool committed = false;

        try
        {
            // Process files before starting the database transaction.
            // Storage validates contents and generates both WebP versions.
            foreach (var file in request.Files)
            {
                await using var input = file.OpenReadStream();
                stored.Add(await _storage.SaveAsync(productId, input, ct));
            }

            // Recheck relationships while writing to prevent races with catalog changes.
            await using var transaction = await _db.Database
                .BeginTransactionAsync(IsolationLevel.Serializable, ct);

            var currentLimit = await GetImageLimitAsync(productId, ct);
            if (!currentLimit.HasValue)
                return NotFound(new { message = "The product was not found." });

            if (!await ColorBelongsToProductAsync(productId, request.ColorId, ct))
                return BadRequest(new { message = "The selected color no longer belongs to this product." });

            var existing = await LoadGalleryAsync(productId, ct);
            // Authoritative check inside the serializable transaction. Count every image,
            // including inactive images and images assigned to a different color.
            if (stored.Count > currentLimit.Value - existing.Count)
                return ImageLimitExceeded(currentLimit.Value, existing.Count);

            // Repair a missing cover before adding new images.
            await EnsurePrimaryAsync(existing, ct);

            var color = request.ColorId.HasValue
                ? await _db.Colors.SingleAsync(x => x.Id == request.ColorId.Value, ct)
                : null;

            int nextOrder = existing.Count == 0
                ? 0
                : checked(existing.Max(x => x.SortOrder) + 1);

            bool needsPrimary = !existing.Any(x => x.IsPrimary && x.IsActive);
            var added = new List<ProductImage>();

            foreach (var item in stored)
            {
                var image = new ProductImage
                {
                    ProductId = productId,
                    ColorId = request.ColorId,
                    Color = color,
                    StorageKey = item.StorageKey,
                    AltText = request.AltText?.Trim() ?? string.Empty,
                    ImageType = request.ImageType,
                    IsPrimary = needsPrimary,
                    SortOrder = nextOrder++,
                    IsActive = true,
                    Width = item.Width,
                    Height = item.Height,
                    FileSizeBytes = item.FileSizeBytes,
                    ContentType = item.ContentType,
                    CreatedAtUtc = DateTime.UtcNow
                };

                needsPrimary = false;
                _db.ProductImages.Add(image);
                added.Add(image);
            }

            await _db.SaveChangesAsync(ct);
            var response = added.Select(ToDto).ToArray();

            ct.ThrowIfCancellationRequested();
            commitAttempted = true;
            await transaction.CommitAsync(CancellationToken.None);
            committed = true;

            return StatusCode(StatusCodes.Status201Created, response);
        }
        catch (InvalidDataException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
        catch (Exception ex) when (IsDatabaseConflict(ex))
        {
            _logger.LogWarning(ex, "Concurrent image upload for product {ProductId}.", productId);
            return Conflict(new { message = "The gallery changed while uploading. Refresh and try again." });
        }
        finally
        {
            // Rollback/no commit: remove files we just created.
            // If commit was attempted but its outcome is uncertain, preserve the
            // files rather than risk deleting files referenced by committed rows.
            if (!commitAttempted)
            {
                foreach (var item in stored)
                    await CleanupFileAsync(item.StorageKey);
            }
            else if (!committed)
            {
                _logger.LogError(
                    "Uncertain database commit during upload for product {ProductId}. Reconcile stored images.",
                    productId);
            }
        }
    }

    [HttpPut("{imageId:int}")]
    [Authorize(Policy = "Products.Edit")]
    public async Task<IActionResult> Update(
        int productId, int imageId,
        [FromBody] UpdateProductImageDto request,
        [FromHeader(Name = WriteHeader)] string? writeHeader,
        CancellationToken ct)
    {
        if (writeHeader != "1")
            return WriteHeaderRequired();

        if (!request.IsActive.HasValue)
            return BadRequest(new { message = "IsActive must be supplied." });

        return await InTransactionAsync(async () =>
        {
            var images = await LoadGalleryAsync(productId, ct);
            var image = images.SingleOrDefault(x => x.Id == imageId);

            if (image is null)
                return NotFound(new { message = "The image was not found." });

            if (!await ColorBelongsToProductAsync(productId, request.ColorId, ct))
                return BadRequest(new { message = "The selected color does not belong to this product." });

            image.ColorId = request.ColorId;
            image.AltText = request.AltText?.Trim() ?? string.Empty;
            image.ImageType = request.ImageType;
            image.IsActive = request.IsActive.Value;

            if (!image.IsActive)
                image.IsPrimary = false;

            // Clear a deactivated cover in SQL before promoting a replacement.
            await _db.SaveChangesAsync(ct);
            await EnsurePrimaryAsync(images, ct);

            return NoContent();
        }, ct);
    }

    [HttpPut("reorder")]
    [Authorize(Policy = "Products.Edit")]
    public async Task<IActionResult> Reorder(
        int productId,
        [FromBody] ReorderProductImagesDto request,
        [FromHeader(Name = WriteHeader)] string? writeHeader,
        CancellationToken ct)
    {
        if (writeHeader != "1")
            return WriteHeaderRequired();

        return await InTransactionAsync(async () =>
        {
            if (!await ProductExistsAsync(productId, ct))
                return NotFound(new { message = "The product was not found." });

            var images = await LoadGalleryAsync(productId, ct);
            var ids = request.ImageIds;

            // The payload is the complete gallery order, including inactive
            // images and images of colors hidden by an admin-side filter.
            if (ids is null || ids.Length != images.Count ||
                ids.Distinct().Count() != ids.Length ||
                !images.Select(x => x.Id).ToHashSet().SetEquals(ids))
            {
                return BadRequest(new
                {
                    message = "Supply every image ID from this product exactly once."
                });
            }

            var byId = images.ToDictionary(x => x.Id);
            for (int index = 0; index < ids.Length; index++)
                byId[ids[index]].SortOrder = index;

            await _db.SaveChangesAsync(ct);
            return NoContent();
        }, ct);
    }

    [HttpPut("{imageId:int}/primary")]
    [Authorize(Policy = "Products.Edit")]
    public async Task<IActionResult> SetPrimary(
        int productId, int imageId,
        [FromHeader(Name = WriteHeader)] string? writeHeader,
        CancellationToken ct)
    {
        if (writeHeader != "1")
            return WriteHeaderRequired();

        return await InTransactionAsync(async () =>
        {
            var images = await LoadGalleryAsync(productId, ct);
            var target = images.SingleOrDefault(x => x.Id == imageId);

            if (target is null)
                return NotFound(new { message = "The image was not found." });

            if (!target.IsActive)
                return BadRequest(new { message = "Activate the image before setting it as the cover." });

            if (target.IsPrimary)
                return NoContent();

            foreach (var former in images.Where(x => x.IsPrimary))
                former.IsPrimary = false;

            // Two saves inside one transaction avoid violating the filtered unique index.
            await _db.SaveChangesAsync(ct);

            target.IsPrimary = true;
            await _db.SaveChangesAsync(ct);

            return NoContent();
        }, ct);
    }

    [HttpDelete("{imageId:int}")]
    [Authorize(Policy = "Products.Delete")]
    public async Task<IActionResult> Delete(
        int productId, int imageId,
        [FromHeader(Name = WriteHeader)] string? writeHeader,
        CancellationToken ct)
    {
        if (writeHeader != "1")
            return WriteHeaderRequired();

        string? key = null;

        var result = await InTransactionAsync(async () =>
        {
            var images = await LoadGalleryAsync(productId, ct);
            var image = images.SingleOrDefault(x => x.Id == imageId);

            if (image is null)
                return NotFound(new { message = "The image was not found." });

            key = image.StorageKey;
            _db.ProductImages.Remove(image);
            images.Remove(image);
            await _db.SaveChangesAsync(ct);
            await EnsurePrimaryAsync(images, ct);

            return NoContent();
        }, ct);

        // Only delete the actual files after the database commit succeeds.
        if (result is NoContentResult && key is not null)
            await CleanupFileAsync(key);

        return result;
    }

    private Task<int?> GetImageLimitAsync(int productId, CancellationToken ct)
        => _db.Products.AsNoTracking().Where(x => x.Id == productId)
            .Select(x => (int?)x.ImageLimit).SingleOrDefaultAsync(ct);

    private IActionResult ImageLimitExceeded(int limit, int count)
        => Conflict(new
        {
            message = $"This product has {count} of {limit} allowed photos. Remove photos or ask an Admin to increase the limit before uploading more."
        });

    private Task<bool> ProductExistsAsync(int productId, CancellationToken ct)
        => _db.Products.AsNoTracking().AnyAsync(x => x.Id == productId, ct);

    private Task<bool> ColorBelongsToProductAsync(
        int productId, int? colorId, CancellationToken ct)
        => !colorId.HasValue
            ? Task.FromResult(true)
            : _db.ProductVariants.AsNoTracking().AnyAsync(x =>
                x.ProductId == productId && x.ColorId == colorId.Value, ct);

    private Task<List<ProductImage>> LoadGalleryAsync(int productId, CancellationToken ct)
        => _db.ProductImages
            .Where(x => x.ProductId == productId)
            .OrderBy(x => x.SortOrder)
            .ThenBy(x => x.Id)
            .ToListAsync(ct);

    private async Task EnsurePrimaryAsync(
        List<ProductImage> images, CancellationToken ct)
    {
        if (images.Any(x => x.IsActive && x.IsPrimary))
            return;

        var next = images.Where(x => x.IsActive)
            .OrderBy(x => x.SortOrder)
            .ThenBy(x => x.Id)
            .FirstOrDefault();

        if (next is null)
            return;

        next.IsPrimary = true;
        await _db.SaveChangesAsync(ct);
    }

    private async Task<IActionResult> InTransactionAsync(
        Func<Task<IActionResult>> operation, CancellationToken ct)
    {
        try
        {
            await using var transaction = await _db.Database
                .BeginTransactionAsync(IsolationLevel.Serializable, ct);

            var result = await operation();
            ct.ThrowIfCancellationRequested();
            await transaction.CommitAsync(CancellationToken.None);
            return result;
        }
        catch (Exception ex) when (IsDatabaseConflict(ex))
        {
            _logger.LogWarning(ex, "A concurrent product gallery operation was rejected.");
            return Conflict(new { message = "The gallery changed. Refresh and try again." });
        }
    }

    private static bool IsDatabaseConflict(Exception ex)
    {
        for (Exception? current = ex; current is not null; current = current.InnerException)
        {
            if (current is DbUpdateConcurrencyException)
                return true;

            if (current is SqlException sql &&
                sql.Number is 1205 or 2601 or 2627 or 547)
                return true;
        }

        return false;
    }

    private async Task CleanupFileAsync(string key)
    {
        try
        {
            await _storage.DeleteAsync(key, CancellationToken.None);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Could not clean up product image files for storage key {StorageKey}.", key);
        }
    }

    private IActionResult WriteHeaderRequired()
        => BadRequest(new { message = "The X-DasaMode-Request header must be set to 1." });

    private static ProductImageDto ToDto(ProductImage image)
    {
        string url = $"/api/admin/products/{image.ProductId}/images/{image.Id}/content";

        return new ProductImageDto(
            image.Id,
            image.ProductId,
            image.ColorId,
            image.Color?.Name,
            image.Color?.HexCode,
            image.AltText,
            (byte)image.ImageType,
            image.IsPrimary,
            image.SortOrder,
            image.IsActive,
            image.Width,
            image.Height,
            image.FileSizeBytes,
            image.ContentType,
            image.CreatedAtUtc,
            url,
            url + "?thumbnail=true");
    }
}

// API-level form DTO: the Application layer remains independent of IFormFile.
// All files in one request receive the same initial color/type/alt text.
// For distinct per-image metadata, submit separately or edit after upload.
public sealed class UploadProductImagesRequest
{
    [Required]
    public List<IFormFile> Files { get; set; } = new();

    [Range(1, int.MaxValue)]
    public int? ColorId { get; set; }

    [StringLength(250)]
    public string? AltText { get; set; }

    [Range(1, 6)]
    public byte ImageType { get; set; } = (byte)ProductImageType.Other;
}

public sealed class UpdateProductImageLimitRequest
{
    [Range(1, Product.MaxImageLimit)]
    public int ImageLimit { get; set; }
}
