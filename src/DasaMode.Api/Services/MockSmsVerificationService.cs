using System.Security.Cryptography;
using System.Text.RegularExpressions;

namespace DasaMode.Api.Services;

// Registered only in Development, never as a fallback in production.
public sealed class MockSmsVerificationService : ISmsVerificationService
{
    private readonly object gate = new();
    private readonly Dictionary<string, Challenge> challenges = new(StringComparer.Ordinal);
    private readonly TimeProvider clock;
    private readonly ILogger<MockSmsVerificationService> logger;

    public MockSmsVerificationService(IWebHostEnvironment environment,
        ILogger<MockSmsVerificationService> logger, TimeProvider? clock = null)
    {
        if (!environment.IsDevelopment())
            throw new InvalidOperationException("Mock SMS is available only in Development.");
        this.logger = logger;
        this.clock = clock ?? TimeProvider.System;
    }

    public Task<string> StartAsync(string phoneNumber, string binding, CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        if (!Regex.IsMatch(phoneNumber, @"^\+[1-9][0-9]{7,14}$"))
            throw new ArgumentException("Use an E.164 phone number.", nameof(phoneNumber));

        lock (gate)
        {
            var now = clock.GetUtcNow();
            foreach (var expired in challenges.Where(pair => pair.Value.ExpiresAt <= now)
                         .Select(pair => pair.Key).ToArray())
                challenges.Remove(expired);

            // One challenge per phone number, with a 60-second resend cooldown.
            if (challenges.TryGetValue(phoneNumber, out var previous) &&
                now < previous.CreatedAt.AddMinutes(1))
                throw new InvalidOperationException("Please wait before requesting another code.");

            if (!challenges.ContainsKey(phoneNumber) && challenges.Count >= 1000)
                throw new InvalidOperationException("The development SMS service is busy.");

            var code = RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("D6");
            var challenge = new Challenge(Guid.NewGuid().ToString("N"), binding, code, now, now.AddMinutes(5), 0);
            challenges[phoneNumber] = challenge;
            // Never print codes outside Development or return a code from the API.
            logger.LogInformation("DEVELOPMENT ONLY: SMS for {Phone}: verification code {Code}", phoneNumber, code);
            return Task.FromResult(challenge.Id);
        }
    }

    public Task<bool> VerifyAsync(string phoneNumber, string binding, string challengeId, string code,
        CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        lock (gate)
        {
            var now = clock.GetUtcNow();
            if (!challenges.TryGetValue(phoneNumber, out var challenge) ||
                challenge.Id != challengeId || challenge.Binding != binding || challenge.ExpiresAt <= now || challenge.Attempts >= 5)
                return Task.FromResult(false);

            if (challenge.Code == code)
            {
                // Consumed challenges cannot be replayed; keep the resend cooldown.
                challenges[phoneNumber] = challenge with { Attempts = 5 };
                return Task.FromResult(true);
            }

            challenges[phoneNumber] = challenge with { Attempts = challenge.Attempts + 1 };
            return Task.FromResult(false);
        }
    }

    private sealed record Challenge(string Id, string Binding, string Code,
        DateTimeOffset CreatedAt, DateTimeOffset ExpiresAt, int Attempts);
}
