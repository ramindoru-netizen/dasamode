namespace DasaMode.Api.Services;

// No email is sent. Replace this sender with a real provider before launch.
public sealed class DevelopmentEmailVerificationSender(
    IWebHostEnvironment environment,
    ILogger<DevelopmentEmailVerificationSender> logger) : IEmailVerificationSender
{
    public Task SendAsync(string email, string token, CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        if (!environment.IsDevelopment())
            throw new InvalidOperationException("Development email delivery is disabled outside Development.");

        logger.LogInformation(
            "DEVELOPMENT ONLY: Email confirmation for {Email}. Token: {Token}", email, token);
        return Task.CompletedTask;
    }
}
