using System.ComponentModel.DataAnnotations;
using DasaMode.Domain.Entities;
using DasaMode.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace DasaMode.Api.Controllers;

[ApiController]
[Route("api/admin/categories")]
[Authorize(Roles = "Admin")]
public class AdminCategoriesController(DasaModeDbContext dbContext) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<List<CategoryResponse>>> GetCategories(CancellationToken cancellationToken)
    {
        var categories = await dbContext.Categories.AsNoTracking().OrderBy(item => item.SortOrder).ThenBy(item => item.Name).ToListAsync(cancellationToken);
        var names = categories.ToDictionary(item => item.Id, item => item.Name);
        return Ok(categories.Select(item => new CategoryResponse(item.Id, item.Name, item.Slug, item.ParentCategoryId, item.ParentCategoryId is int parentId && names.TryGetValue(parentId, out var parentName) ? parentName : null, item.SortOrder, item.IsActive)).ToList());
    }

    [HttpPost]
    public async Task<ActionResult<CategoryResponse>> CreateCategory(CategoryRequest request, CancellationToken cancellationToken)
    {
        if (request.ParentCategoryId is int parentId && !await dbContext.Categories.AnyAsync(item => item.Id == parentId, cancellationToken)) return BadRequest(new { message = "Select a valid parent category." });
        var item = new Category { Name = request.Name.Trim(), Slug = request.Slug.Trim().ToLowerInvariant(), ParentCategoryId = request.ParentCategoryId, SortOrder = request.SortOrder, IsActive = true };
        dbContext.Categories.Add(item);
        try { await dbContext.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: 2601 or 2627 }) { return Conflict(new { message = "A category with this name or slug already exists." }); }
        return StatusCode(201, new CategoryResponse(item.Id, item.Name, item.Slug, item.ParentCategoryId, null, item.SortOrder, item.IsActive));
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> UpdateCategory(int id, CategoryRequest request, CancellationToken cancellationToken)
    {
        if (request.ParentCategoryId == id) return BadRequest(new { message = "A category cannot be its own parent." });
        if (request.ParentCategoryId is int parentId && !await dbContext.Categories.AnyAsync(item => item.Id == parentId, cancellationToken)) return BadRequest(new { message = "Select a valid parent category." });
        var item = await dbContext.Categories.SingleOrDefaultAsync(item => item.Id == id, cancellationToken);
        if (item is null) return NotFound();
        item.Name = request.Name.Trim(); item.Slug = request.Slug.Trim().ToLowerInvariant(); item.ParentCategoryId = request.ParentCategoryId; item.SortOrder = request.SortOrder; item.IsActive = request.IsActive!.Value;
        try { await dbContext.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: 2601 or 2627 }) { return Conflict(new { message = "A category with this name or slug already exists." }); }
        return NoContent();
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> DeleteCategory(int id, CancellationToken cancellationToken)
    {
        try { var count = await dbContext.Categories.Where(item => item.Id == id).ExecuteDeleteAsync(cancellationToken); return count == 0 ? NotFound() : NoContent(); }
        catch (SqlException exception) when (exception.Number == 547) { return Conflict(new { message = "This category is in use or has child categories. Deactivate it instead." }); }
    }

    public sealed record CategoryResponse(int Id, string Name, string Slug, int? ParentCategoryId, string? ParentCategoryName, int SortOrder, bool IsActive);
    public sealed record CategoryRequest([Required, StringLength(100)] string Name, [Required, StringLength(100)] string Slug, int? ParentCategoryId, int SortOrder, [Required] bool? IsActive);
}
