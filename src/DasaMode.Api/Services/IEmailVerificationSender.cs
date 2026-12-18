namespace DasaMode.Api.Services;

public interface IEmailVerificationSender
{
    Task SendAsync(string email, string token, CancellationToken cancellationToken = default);
}
