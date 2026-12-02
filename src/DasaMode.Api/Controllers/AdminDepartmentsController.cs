using DasaMode.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.ComponentModel.DataAnnotations;
using DasaMode.Domain.Entities;
using Microsoft.Data.SqlClient;

namespace DasaMode.Api.Controllers;

[ApiController]
[Route("api/admin/departments")]
[Authorize(Roles = "Admin")]
public class AdminDepartmentsController : ControllerBase
{
    private readonly DasaModeDbContext _dbContext;

    public AdminDepartmentsController(DasaModeDbContext dbContext)
    {
        _dbContext = dbContext;
    }

    [HttpGet]
    public async Task<ActionResult<List<DepartmentResponse>>> GetDepartments(
        CancellationToken cancellationToken)
    {
        var departments = await _dbContext.Departments
            .AsNoTracking()
            .OrderBy(department => department.Name)
            .Select(department => new DepartmentResponse(
                department.Id,
                department.Name,
                department.IsActive))
            .ToListAsync(cancellationToken);

        return Ok(departments);
    }

    public sealed record DepartmentResponse(int Id, string Name, bool IsActive);


    [HttpPost]
    public async Task<ActionResult<DepartmentResponse>> CreateDepartment(
    CreateDepartmentRequest request,
    CancellationToken cancellationToken)
    {
        var department = new Department
        {
            Name = request.Name.Trim(),
            IsActive = true
        };

        _dbContext.Departments.Add(department);

        try
        {
            await _dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception)
            when (exception.InnerException is SqlException { Number: 2601 or 2627 })
        {
            return Conflict(new { message = "A department with this name already exists." });
        }

        var response = new DepartmentResponse(
            department.Id,
            department.Name,
            department.IsActive);

        return StatusCode(201, response);
    }

    public sealed record CreateDepartmentRequest(
       [Required, StringLength(100)] string Name);

    [HttpPut("{id:int}")]
    public async Task<IActionResult> UpdateDepartment(
    int id,
    UpdateDepartmentRequest request,
    CancellationToken cancellationToken)
    {
        var department = await _dbContext.Departments
            .SingleOrDefaultAsync(item => item.Id == id, cancellationToken);

        if (department is null)
        {
            return NotFound();
        }

        department.Name = request.Name.Trim();
        department.IsActive = request.IsActive!.Value;

        try
        {
            await _dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception)
            when (exception.InnerException is SqlException { Number: 2601 or 2627 })
        {
            return Conflict(new { message = "A department with this name already exists." });
        }

        return NoContent();
    }
    [HttpDelete("{id:int}")]
    public async Task<IActionResult> DeleteDepartment(
    int id,
    CancellationToken cancellationToken)
    {
        try
        {
            var deletedCount = await _dbContext.Departments
                .Where(department => department.Id == id)
                .ExecuteDeleteAsync(cancellationToken);

            return deletedCount == 0 ? NotFound() : NoContent();
        }
        catch (SqlException exception) when (exception.Number == 547)
        {
            return Conflict(new
            {
                message = "This department is in use. You can deactivate it instead."
            });
        }
    }
    public sealed record UpdateDepartmentRequest(
        [Required, StringLength(100)] string Name,
        [Required] bool? IsActive);
}

