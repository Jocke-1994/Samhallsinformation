namespace Samhallsinformation.Models;

public class UserSourcePreference
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public int SourceId { get; set; }
    public bool IsActive { get; set; } = true;
    public int SortOrder { get; set; }

    // Användaren har själv bockat ur just det här flödet i en grupp hen följer
    // (t.ex. Polisen Nyheter men inte resten av Polisen). Då slår
    // SyskonBackfill inte på det igen. Nollställs när flödet slås på igen,
    // eller när hela gruppen följs på nytt.
    public bool BortvaltFlode { get; set; }

    public User User { get; set; } = null!;
    public Source Source { get; set; } = null!;
}
