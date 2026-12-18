namespace DasaMode.Api.Services;

public interface ISmsVerificationService
{
    // A future real provider can own the challenge and code verification.
    // Phone numbers must be normalized to E.164 before invoking the provider.
    // The binding is a server-generated account and operation context, never client-controlled.
    Task<string> StartAsync(string phoneNumber, string binding, CancellationToken cancellationToken = default);
    Task<bool> VerifyAsync(string phoneNumber, string binding, string challengeId, string code,
        CancellationToken cancellationToken = default);
}
