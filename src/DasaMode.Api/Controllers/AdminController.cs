using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;

namespace DasaMode.Api.Controllers;

[ApiController]
[Route("api/admin")]
[Authorize(Roles = AdminController.StaffRoles)]
public class AdminController(
    UserManager<IdentityUser> users,
    SignInManager<IdentityUser> signIn,
    IAuthorizationService authorization) : ControllerBase
{
    private const string AdminRole = "Admin";
    private const string StaffRoles =
        AdminRole + ",InventoryViewer,ProductViewer,ProductCreator,ProductEditor,ProductDeleter";

    private static readonly HashSet<string> StaffRoleNames =
        new(StaffRoles.Split(','), StringComparer.OrdinalIgnoreCase);

    private static readonly string[] DashboardPolicies =
    [
        "Inventory.View",
        "Products.View",
        "Products.Create",
        "Products.Edit",
        "Products.Delete"
    ];

    [AllowAnonymous]
    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginRequest request)
    {
        var user = await users.FindByNameAsync(request.UserName);
        if (user is null)
        {
            return Unauthorized();
        }

        var roles = await users.GetRolesAsync(user);
        if (!roles.Any(StaffRoleNames.Contains))
        {
            return Unauthorized();
        }

        var result = await signIn.PasswordSignInAsync(
            user, request.Password, isPersistent: false, lockoutOnFailure: true);

        if (!result.Succeeded)
        {
            return Unauthorized();
        }

        return Ok(new { userName = user.UserName });
    }

    [HttpGet("me")]
    public async Task<IActionResult> Me()
    {
        var permissions = new List<string>();

        foreach (var policy in DashboardPolicies)
        {
            var result = await authorization.AuthorizeAsync(User, policy);
            if (result.Succeeded)
            {
                permissions.Add(policy);
            }
        }

        return Ok(new
        {
            userName = User.Identity?.Name,
            isAdmin = User.IsInRole(AdminRole),
            permissions
        });
    }

    [HttpPost("logout")]
    public async Task<IActionResult> Logout()
    {
        await signIn.SignOutAsync();
        return NoContent();
    }
}

public record LoginRequest(string UserName, string Password);