using UnrealBuildTool;

public class UnmarkedTarget : TargetRules
{
	public UnmarkedTarget(TargetInfo Target) : base(Target)
	{
		Type = TargetType.Game;
		DefaultBuildSettings = BuildSettingsVersion.Latest;
		IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
		ExtraModuleNames.Add("Unmarked");
	}
}
