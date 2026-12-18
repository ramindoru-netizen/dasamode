using System.ComponentModel.DataAnnotations;
using DasaMode.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DasaMode.Api.Controllers;

[ApiController]
[Route("api/admin/users")]
[Authorize(Roles = "Admin")]
public class AdminUsersController(
    DasaModeDbContext db,
    UserManager<IdentityUser> userManager,
    RoleManager<IdentityRole> roleManager) : ControllerBase
{
    private const string CustomerRole = "Customer";

    [HttpGet]
    public async Task<IActionResult> GetUsers(CancellationToken cancellationToken)
    {
        var users = await db.Users
            .AsNoTracking()
            .Where(user => !(
                from membership in db.UserRoles
                join role in db.Roles on membership.RoleId equals role.Id
                where membership.UserId == user.Id && role.NormalizedName == "CUSTOMER"
                select membership).Any())
            .OrderBy(user => user.UserName)
            .Select(user => new
            {
                user.Id,
                user.UserName,
                user.Email,
                Roles = (
                    from membership in db.UserRoles
                    join role in db.Roles on membership.RoleId equals role.Id
                    where membership.UserId == user.Id
                    orderby role.Name
                    select role.Name
                ).ToList()
            })
            .ToListAsync(cancellationToken);

        return Ok(users);
    }

    [HttpGet("roles")]
    public async Task<IActionResult> GetRoles(CancellationToken cancellationToken)
    {
        var roles = await db.Roles
            .AsNoTracking()
            .Where(role => role.NormalizedName != "CUSTOMER")
            .OrderBy(role => role.Name)
            .Select(role => role.Name!)
            .ToListAsync(cancellationToken);

        return Ok(roles);
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetUser(string id)
    {
        var user = await userManager.FindByIdAsync(id);

        if (user is null || await userManager.IsInRoleAsync(user, CustomerRole))
        {
            return NotFound();
        }

        var roles = await userManager.GetRolesAsync(user);

        return Ok(new
        {
            user.Id,
            user.UserName,
            user.Email,
            Roles = roles.OrderBy(role => role).ToArray()
        });
    }


    [HttpPut("{id}")]
    public async Task<IActionResult> UpdateUser(
    string id,
    UpdateUserRequest request,
    CancellationToken cancellationToken)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(
            System.Data.IsolationLevel.Serializable,
            cancellationToken);

        var user = await userManager.FindByIdAsync(id);
        if (user is null || await userManager.IsInRoleAsync(user, CustomerRole))
        {
            return NotFound();
        }

        var userName = request.UserName.Trim();
        var email = string.IsNullOrWhiteSpace(request.Email)
            ? null
            : request.Email.Trim();

        if (request.Role is not null)
        {
            var role = await roleManager.FindByNameAsync(request.Role.Trim());
            if (role?.Name is not { } roleName ||
                string.Equals(roleName, CustomerRole, StringComparison.OrdinalIgnoreCase))
            {
                ModelState.AddModelError(nameof(request.Role), "Select an existing role.");
                return ValidationProblem(ModelState);
            }

            var currentRoles = await userManager.GetRolesAsync(user);
            var rolesToRemove = currentRoles.Where(currentRole => currentRole != roleName).ToArray();
            if (rolesToRemove.Contains("Admin"))
            {
                var adminRole = await roleManager.FindByNameAsync("Admin");
                if (adminRole is null || !await db.UserRoles.AnyAsync(
                    membership => membership.RoleId == adminRole.Id
                        && membership.UserId != user.Id,
                    cancellationToken))
                {
                    return Conflict(new { message = "You cannot change the role of the last Admin account." });
                }
            }

            var shouldAddRole = !currentRoles.Contains(roleName);
            if (shouldAddRole || rolesToRemove.Length > 0)
            {
                if (shouldAddRole)
                {
                    var addResult = await userManager.AddToRoleAsync(user, roleName);
                    if (!addResult.Succeeded)
                    {
                        return IdentityValidationProblem(addResult);
                    }
                }

                if (rolesToRemove.Length > 0)
                {
                    var removeResult = await userManager.RemoveFromRolesAsync(user, rolesToRemove);
                    if (!removeResult.Succeeded)
                    {
                        return IdentityValidationProblem(removeResult);
                    }
                }

                var stampResult = await userManager.UpdateSecurityStampAsync(user);
                if (!stampResult.Succeeded)
                {
                    return IdentityValidationProblem(stampResult);
                }
            }
        }

        if (user.UserName != userName)
        {
            var result = await userManager.SetUserNameAsync(user, userName);

            if (!result.Succeeded)
            {
                return IdentityValidationProblem(result);
            }
        }

        if (user.Email != email)
        {
            var result = await userManager.SetEmailAsync(user, email);

            if (!result.Succeeded)
            {
                return IdentityValidationProblem(result);
            }
        }

        await transaction.CommitAsync(cancellationToken);
        return NoContent();
    }

    public sealed class UpdateUserRequest
    {
        [Required, StringLength(256)]
        public string UserName { get; init; } = string.Empty;

        [EmailAddress, StringLength(256)]
        public string? Email { get; init; }

        [StringLength(256)]
        public string? Role { get; init; }
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> DeleteUser(
    string id,
    CancellationToken cancellationToken)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(
            System.Data.IsolationLevel.Serializable,
            cancellationToken);

        var user = await userManager.FindByIdAsync(id);
        if (user is null || await userManager.IsInRoleAsync(user, CustomerRole))
        {
            return NotFound();
        }

        if (user.Id == userManager.GetUserId(User))
        {
            return Conflict(new { message = "You cannot delete your own account." });
        }

        if (await userManager.IsInRoleAsync(user, "Admin"))
        {
            var adminRole = await roleManager.FindByNameAsync("Admin");
            if (adminRole is null)
            {
                return Conflict(new { message = "The Admin role could not be verified." });
            }

            var hasAnotherAdmin = await db.UserRoles.AnyAsync(
                membership => membership.RoleId == adminRole.Id
                    && membership.UserId != user.Id,
                cancellationToken);

            if (!hasAnotherAdmin)
            {
                return Conflict(new { message = "You cannot delete the last Admin account." });
            }
        }

        var result = await userManager.DeleteAsync(user);
        if (!result.Succeeded)
        {
            return IdentityValidationProblem(result);
        }

        await transaction.CommitAsync(cancellationToken);
        return NoContent();
    }

    [HttpPost]
    public async Task<IActionResult> CreateUser(
        CreateUserRequest request,
        CancellationToken cancellationToken)
    {
        var role = await roleManager.FindByNameAsync(request.Role.Trim());
        if (role?.Name is not { } roleName ||
                string.Equals(roleName, CustomerRole, StringComparison.OrdinalIgnoreCase))
        {
            ModelState.AddModelError(nameof(request.Role), "Select an existing role.");
            return ValidationProblem(ModelState);
        }

        var user = new IdentityUser
        {
            UserName = request.UserName.Trim(),
            Email = request.Email.Trim()
        };

        await using var transaction =
            await db.Database.BeginTransactionAsync(cancellationToken);

        var createResult = await userManager.CreateAsync(user, request.Password);
        if (!createResult.Succeeded)
        {
            return IdentityValidationProblem(createResult);
        }

        var roleResult = await userManager.AddToRoleAsync(user, roleName);
        if (!roleResult.Succeeded)
        {
            return IdentityValidationProblem(roleResult);
        }

        await transaction.CommitAsync(cancellationToken);

        return StatusCode(StatusCodes.Status201Created, new
        {
            user.Id,
            user.UserName,
            user.Email,
            Roles = new[] { roleName }
        });
    }

    private IActionResult IdentityValidationProblem(IdentityResult result)
    {
        foreach (var error in result.Errors)
        {
            ModelState.AddModelError(error.Code, error.Description);
        }

        return ValidationProblem(ModelState);
    }

    public sealed class CreateUserRequest
    {
        [Required, StringLength(256)]
        public string UserName { get; init; } = string.Empty;

        [Required, EmailAddress, StringLength(256)]
        public string Email { get; init; } = string.Empty;

        [Required]
        public string Password { get; init; } = string.Empty;

        [Required, StringLength(256)]
        public string Role { get; init; } = string.Empty;
    }
}