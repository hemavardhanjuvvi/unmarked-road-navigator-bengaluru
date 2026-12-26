using UnrealBuildTool;

public class UnmarkedEditorTarget : TargetRules
{
	public UnmarkedEditorTarget(TargetInfo Target) : base(Target)
	{
		Type = TargetType.Editor;
		DefaultBuildSettings = BuildSettingsVersion.Latest;
		IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
		ExtraModuleNames.Add("Unmarked");
	}
}
