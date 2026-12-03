using System.ComponentModel.DataAnnotations;
using DasaMode.Domain.Entities;
using DasaMode.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace DasaMode.Api.Controllers;

[ApiController]
[Route("api/admin/necklines-collars")]
[Authorize(Roles = "Admin")]
public class AdminNecklinesCollarsController : ControllerBase
{
    private readonly DasaModeDbContext _dbContext;

    public AdminNecklinesCollarsController(DasaModeDbContext dbContext)
    {
        _dbContext = dbContext;
    }

    [HttpGet]
    public async Task<ActionResult<List<NecklinesCollarsResponse>>> GetNecklinesCollars(CancellationToken cancellationToken)
    {
        var items = await _dbContext.NecklinesCollars
            .AsNoTracking()
            .OrderBy(item => item.Name)
            .Select(item => new NecklinesCollarsResponse(item.Id, item.Name, item.IsActive))
            .ToListAsync(cancellationToken);

        return Ok(items);
    }

    [HttpPost]
    public async Task<ActionResult<NecklinesCollarsResponse>> CreateNecklinesCollars(
        CreateNecklinesCollarsRequest request,
        CancellationToken cancellationToken)
    {
        var item = new NecklinesCollars { Name = request.Name.Trim(), IsActive = true };
        _dbContext.NecklinesCollars.Add(item);

        try
        {
            await _dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception)
            when (exception.InnerException is SqlException { Number: 2601 or 2627 })
        {
            return Conflict(new { message = "A neckline or collar with this name already exists." });
        }

        return StatusCode(StatusCodes.Status201Created,
            new NecklinesCollarsResponse(item.Id, item.Name, item.IsActive));
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> UpdateNecklinesCollars(
        int id,
        UpdateNecklinesCollarsRequest request,
        CancellationToken cancellationToken)
    {
        var item = await _dbContext.NecklinesCollars
            .SingleOrDefaultAsync(item => item.Id == id, cancellationToken);

        if (item is null)
        {
            return NotFound();
        }

        item.Name = request.Name.Trim();
        item.IsActive = request.IsActive!.Value;

        try
        {
            await _dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception)
            when (exception.InnerException is SqlException { Number: 2601 or 2627 })
        {
            return Conflict(new { message = "A neckline or collar with this name already exists." });
        }

        return NoContent();
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> DeleteNecklinesCollars(int id, CancellationToken cancellationToken)
    {
        try
        {
            var deletedCount = await _dbContext.NecklinesCollars
                .Where(item => item.Id == id)
                .ExecuteDeleteAsync(cancellationToken);

            return deletedCount == 0 ? NotFound() : NoContent();
        }
        catch (SqlException exception) when (exception.Number == 547)
        {
            return Conflict(new { message = "This neckline or collar is in use. You can deactivate it instead." });
        }
    }

    public sealed record NecklinesCollarsResponse(int Id, string Name, bool IsActive);

    public sealed record CreateNecklinesCollarsRequest([Required, StringLength(100)] string Name);

    public sealed record UpdateNecklinesCollarsRequest(
        [Required, StringLength(100)] string Name,
        [Required] bool? IsActive);
}
