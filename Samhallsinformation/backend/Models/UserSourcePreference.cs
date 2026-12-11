namespace Samhallsinformation.Models;

public class UserSourcePreference
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public int SourceId { get; set; }
    public bool IsActive { get; set; } = true;
    public int SortOrder { get; set; }

    // Användaren (eller admin) har stängt av den här källan. Då slår
    // SyskonBackfill inte på den igen, t.ex. när hen bockat ur Polisen Nyheter men
    // följer resten av Polisen. Tas bort när källan slås på, och för gruppens
    // opublicerade flöden när hela gruppen följs på nytt.
    public bool BortvaltFlode { get; set; }

    public User User { get; set; } = null!;
    public Source Source { get; set; } = null!;
}
