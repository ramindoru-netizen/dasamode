using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;

namespace DasaMode.Api.Authentication;

public static class CustomerSession
{
    public const string Scheme = "DasaMode.Customer";
    public const string Role = "Customer";

    public static IServiceCollection AddCustomerSession(this IServiceCollection services)
    {
        // Do not change ASP.NET Core Identity's default staff scheme.
        services.AddAuthentication().AddCookie(Scheme, options =>
        {
            options.Cookie.Name = ".DasaMode.Customer";
            options.Cookie.Path = "/api/customer";
            options.Cookie.HttpOnly = true;
            options.Cookie.SecurePolicy = CookieSecurePolicy.Always;
            options.Cookie.SameSite = SameSiteMode.Lax;
            options.Cookie.IsEssential = true;
            options.ExpireTimeSpan = TimeSpan.FromHours(8);
            options.SlidingExpiration = false;

            // API calls return status codes instead of redirecting to HTML login pages.
            options.Events.OnRedirectToLogin = context =>
            {
                context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                return Task.CompletedTask;
            };
            options.Events.OnRedirectToAccessDenied = context =>
            {
                context.Response.StatusCode = StatusCodes.Status403Forbidden;
                return Task.CompletedTask;
            };

            // Revalidate the customer on protected requests. Staff cookies are unaffected.
            options.Events.OnValidatePrincipal = async context =>
            {
                var environment = context.HttpContext.RequestServices.GetRequiredService<IWebHostEnvironment>();
                var users = context.HttpContext.RequestServices.GetRequiredService<UserManager<IdentityUser>>();
                var identityOptions = context.HttpContext.RequestServices.GetRequiredService<IOptions<IdentityOptions>>().Value;
                var principal = context.Principal;
                var user = principal is null ? null : await users.GetUserAsync(principal);
                var stamp = principal?.FindFirst(identityOptions.ClaimsIdentity.SecurityStampClaimType)?.Value;
                var valid = environment.IsDevelopment() &&
                    user is { EmailConfirmed: true } &&
                    stamp is not null &&
                    string.Equals(stamp, await users.GetSecurityStampAsync(user), StringComparison.Ordinal);

                if (valid)
                {
                    var roles = await users.GetRolesAsync(user!);
                    valid = roles.Count == 1 && roles.Contains(Role) &&
                        !await users.IsLockedOutAsync(user!);
                }

                if (!valid)
                {
                    context.RejectPrincipal();
                    await context.HttpContext.SignOutAsync(Scheme);
                }
            };
        });
        return services;
    }
}
