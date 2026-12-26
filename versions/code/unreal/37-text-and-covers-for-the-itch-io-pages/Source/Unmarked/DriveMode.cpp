#include "DriveMode.h"
#include "Camera/CameraComponent.h"
#include "Engine/Canvas.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/Engine.h"
#include "Engine/StaticMeshActor.h"
#include "GameFramework/PlayerController.h"
#include "GameFramework/SpringArmComponent.h"
#include "InputCoreTypes.h"
#include "Kismet/GameplayStatics.h"
#include "Misc/CommandLine.h"
#include "Misc/PackageName.h"
#include "Misc/Parse.h"
#include "Modules/ModuleManager.h"
#include "GameMapsSettings.h"
#if PLATFORM_WASM
#include <emscripten.h>
#include <emscripten/threading.h>
#endif

IMPLEMENT_PRIMARY_GAME_MODULE(FDefaultGameModuleImpl, Unmarked, "Unmarked");

namespace
{
	constexpr double Tick20 = 0.05;
	int32 FindRoad(const FString& Level) { for (size_t i = 0; i < unmarked::Roads.size(); i++) if (Level == unmarked::Roads[i].Level) return int32(i); return 0; }
	/** The map has metres with north up; Unreal has centimetres with y to the south. */
	FVector ToUnreal(double X, double Y) { return FVector(X * 100, -Y * 100, 0); }
}

ADriveMode::ADriveMode()
{
	DefaultPawnClass = ADriveCar::StaticClass();
	HUDClass = ADriveWords::StaticClass();
}

ADriveCar::ADriveCar()
{
	PrimaryActorTick.bCanEverTick = true;
	RootComponent = CreateDefaultSubobject<USceneComponent>(TEXT("Root"));
	Arm = CreateDefaultSubobject<USpringArmComponent>(TEXT("Arm"));
	Arm->SetupAttachment(RootComponent);
	Arm->SetRelativeLocation(FVector(0, 0, 130));
	Arm->SetRelativeRotation(FRotator(-11, 0, 0));
	Arm->TargetArmLength = 650;
	Arm->bEnableCameraRotationLag = true;
	Arm->CameraRotationLagSpeed = 5;
	Arm->bDoCollisionTest = false;
	Camera = CreateDefaultSubobject<UCameraComponent>(TEXT("Camera"));
	Camera->SetupAttachment(Arm);
	Camera->SetFieldOfView(78);
}

static bool HasRoad(const char* Level) { return FPackageName::DoesPackageExist(FString(TEXT("/Game/Bengaluru/")) + Level); }

/** The next road that this copy of the game holds: the browser version comes in parts. */
static const char* NextRoad(int32 Road)
{
	const int32 Count = int32(unmarked::Roads.size());
	for (int32 i = 1; i < Count; i++) if (HasRoad(unmarked::Roads[(Road + i) % Count].Level)) return unmarked::Roads[(Road + i) % Count].Level;
	return unmarked::Roads[Road].Level;
}

/** In the browser the page opens again with the other road: changing the level inside one page made Chrome lose the graphics chip on every try. */
static void OpenRoad(const UObject* World, const char* Level)
{
#if PLATFORM_WASM
	MAIN_THREAD_EM_ASM({ const u = new URL(location.href); u.searchParams.set('args', '/Game/Bengaluru/' + UTF8ToString($0)); location.assign(u.href); }, Level);
#else
	UGameplayStatics::OpenLevel(World, FName(Level));
#endif
}

void UStreetGame::Init()
{
	Super::Init();
	FString First; const TCHAR* Line = FCommandLine::Get();          // a finished game does not take the road from its start line by itself
	for (const auto& One : unmarked::Roads) if (FString(Line).Contains(FString(TEXT("/Game/Bengaluru/")) + One.Level) && HasRoad(One.Level)) First = FString(TEXT("/Game/Bengaluru/")) + One.Level;
	if (!First.IsEmpty()) UGameMapsSettings::SetGameDefaultMap(First);
}

void ADriveCar::BeginPlay()
{
	Super::BeginPlay();
	const FString Level = UGameplayStatics::GetCurrentLevelName(this, true);
	Road = FindRoad(Level);
	Game = MakeUnique<unmarked::Drive>(Road, 40, FMath::Rand(), !FParse::Param(FCommandLine::Get(), TEXT("NoPeople")));
	Before = Game->Me;
	PutTraffic();
	PutPeople();
	TArray<AActor*> Parts;
	UGameplayStatics::GetAllActorsWithTag(this, TEXT("Car"), Parts);
	for (AActor* Part : Parts)
	{
		Part->SetActorEnableCollision(false);
		Part->AttachToComponent(RootComponent, FAttachmentTransformRules::SnapToTargetNotIncludingScale);
	}
}

/** Gives every other road user a body, copied from the patterns that build_street.py left below the ground. */
void ADriveCar::PutTraffic()
{
	static const TPair<unmarked::Kind, const TCHAR*> Names[] = {{unmarked::Kind::Auto, TEXT("auto")}, {unmarked::Kind::Bike, TEXT("bike")}, {unmarked::Kind::Cycle, TEXT("cycle")}, {unmarked::Kind::Car, TEXT("car")}, {unmarked::Kind::Bus, TEXT("bus")}, {unmarked::Kind::Truck, TEXT("truck")}};
	TArray<AActor*> Patterns;
	UGameplayStatics::GetAllActorsWithTag(this, TEXT("Traffic"), Patterns);
	for (AActor* Pattern : Patterns) Pattern->SetActorHiddenInGame(true);
	for (const unmarked::Other& Who : Game->Others)
	{
		TArray<UStaticMesh*> Fits;
		for (const auto& Name : Names)
			if (Name.Key == Who.What)
				for (AActor* Pattern : Patterns)
					if (const AStaticMeshActor* Model = Cast<AStaticMeshActor>(Pattern); Model && Pattern->ActorHasTag(Name.Value)) Fits.Add(Model->GetStaticMeshComponent()->GetStaticMesh());
		Traffic.Add(Body(Fits.Num() ? Fits[Who.Look % Fits.Num()] : nullptr));
		TrafficBefore.Add(Who.At);
	}
}

UStaticMeshComponent* ADriveCar::Body(UStaticMesh* Mesh)
{
	UStaticMeshComponent* Shape = NewObject<UStaticMeshComponent>(this);
	Shape->SetMobility(EComponentMobility::Movable);
	Shape->SetUsingAbsoluteLocation(true);
	Shape->SetUsingAbsoluteRotation(true);
	Shape->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	if (Mesh) Shape->SetStaticMesh(Mesh);
	Shape->SetupAttachment(RootComponent);
	Shape->RegisterComponent();
	return Shape;
}

/** Collects the figures that build_street.py left below the ground, each with its poses in order (0 stands, 1 to 10 walk). */
void ADriveCar::PutPeople()
{
	TArray<AActor*> Patterns;
	UGameplayStatics::GetAllActorsWithTag(this, TEXT("Walker"), Patterns);
	TMap<FName, TMap<int32, UStaticMesh*>> Found;
	for (AActor* Pattern : Patterns)
	{
		Pattern->SetActorHiddenInGame(true);
		const AStaticMeshActor* Shape = Cast<AStaticMeshActor>(Pattern);
		if (Shape && Pattern->Tags.Num() >= 3) Found.FindOrAdd(Pattern->Tags[1]).Add(FCString::Atoi(*Pattern->Tags[2].ToString()), Shape->GetStaticMeshComponent()->GetStaticMesh());
	}
	for (auto& One : Found)
	{
		FFigure Figure;
		const FString Name = One.Key.ToString();                          // person_03, cow_00, dog_01
		Figure.Kind = Name.StartsWith(TEXT("person")) ? TEXT("person") : Name.StartsWith(TEXT("cow")) ? TEXT("cow") : TEXT("dog");
		One.Value.KeySort([](int32 A, int32 B) { return A < B; });
		One.Value.GenerateValueArray(Figure.Poses);
		if (Figure.Poses.Num() == 11) Figures.Add(MoveTemp(Figure));
	}
	for (const unmarked::Walker& Who : Game->Walkers)
	{
		const FName Kind = Who.What == unmarked::Kind::Pedestrian ? TEXT("person") : Who.Dog ? TEXT("dog") : TEXT("cow");
		TArray<int32> Fits;
		for (int32 i = 0; i < Figures.Num(); i++) if (Figures[i].Kind == Kind) Fits.Add(i);
		PeopleLook.Add(Fits.Num() ? Fits[Who.Look % Fits.Num()] : INDEX_NONE);
		People.Add(Body(PeopleLook.Last() == INDEX_NONE ? nullptr : Figures[PeopleLook.Last()].Poses[0]));
		PeopleBefore.Add(Who.At);
	}
}

void ADriveCar::MovePeople(double Part)
{
	const int32 Count = FMath::Min(People.Num(), int32(Game->Walkers.size()));      // a restart may place one fewer
	for (int32 i = 0; i < People.Num(); i++)
	{
		if (i >= Count || PeopleLook[i] == INDEX_NONE) { People[i]->SetVisibility(false); continue; }
		const unmarked::Walker& Who = Game->Walkers[i];
		const unmarked::Pose& A = PeopleBefore[i];
		const unmarked::Pose& B = Who.At;
		FVector At = ToUnreal(FMath::Lerp(A.x, B.x, Part), FMath::Lerp(A.y, B.y, Part));
		if (Game->OnPath(Who)) At.Z = 11;
		People[i]->SetWorldLocationAndRotation(At, FRotator(0, -FMath::RadiansToDegrees(A.heading + unmarked::Wrap(B.heading - A.heading) * Part), 0));
		if (FMath::Square(B.x - Game->Me.x) + FMath::Square(B.y - Game->Me.y) > 80 * 80) continue;      // too far to see the steps
		const double Stride = Who.What == unmarked::Kind::Pedestrian ? 1.15 : Who.Dog ? 0.62 : 1.3;
		UStaticMesh* Pose = Figures[PeopleLook[i]].Poses[Who.V > 0.1 ? 1 + int32(Who.Walked / Stride * 10) % 10 : 0];
		if (People[i]->GetStaticMesh() != Pose) People[i]->SetStaticMesh(Pose);
	}
}

void ADriveCar::MoveTraffic(double Part)
{
	for (int32 i = 0; i < Traffic.Num(); i++)
	{
		const unmarked::Pose& A = TrafficBefore[i];
		const unmarked::Pose& B = Game->Others[i].At;
		const bool bJump = FMath::Square(A.x - B.x) + FMath::Square(A.y - B.y) > 25;      // came in again at the other end
		const double P = bJump ? 1 : Part;
		Traffic[i]->SetWorldLocationAndRotation(ToUnreal(FMath::Lerp(A.x, B.x, P), FMath::Lerp(A.y, B.y, P)), FRotator(0, -FMath::RadiansToDegrees(A.heading + unmarked::Wrap(B.heading - A.heading) * P), 0));
	}
}

void ADriveCar::ReadKeys(float DeltaSeconds)
{
	const APlayerController* Player = Cast<APlayerController>(GetController());
	if (!Player) return;
	auto Down = [Player](const FKey& A, const FKey& B) { return Player->IsInputKeyDown(A) || Player->IsInputKeyDown(B) ? 1.0 : 0.0; };
	unmarked::Pedals& Hands = Game->Hands;
	Hands.Gas = FMath::Max(Down(EKeys::W, EKeys::Up), double(Player->GetInputAnalogKeyState(EKeys::Gamepad_RightTriggerAxis)));
	Hands.Brake = FMath::Max(Down(EKeys::S, EKeys::Down), double(Player->GetInputAnalogKeyState(EKeys::Gamepad_LeftTriggerAxis)));
	const double Stick = Player->GetInputAnalogKeyState(EKeys::Gamepad_LeftX);
	Hands.Steer = FMath::Clamp(Down(EKeys::A, EKeys::Left) - Down(EKeys::D, EKeys::Right) - (FMath::Abs(Stick) > 0.12 ? Stick : 0.0), -1.0, 1.0);
	Hands.Hand = Player->IsInputKeyDown(EKeys::SpaceBar);
	if (Player->WasInputKeyJustPressed(EKeys::M))
	{
		if (!Game->SwitchTo(!Game->Auto)) Say(TEXT("Turn the car round first, then press M"));
		else Say(Game->Auto ? TEXT("Automatic: the car drives itself") : TEXT("Manual: you drive"));
	}
	if (Player->WasInputKeyJustPressed(EKeys::R)) { Game->Restart(); Before = Game->Me; Left = 0; }
	if (Player->WasInputKeyJustPressed(EKeys::N)) OpenRoad(this, NextRoad(Road));
	if (Player->WasInputKeyJustPressed(EKeys::C))
	{
		View = (View + 1) % 3;
		Arm->TargetArmLength = View == 0 ? 650 : View == 1 ? 1100 : 0;
		Arm->SetRelativeLocation(View == 2 ? FVector(95, 0, 118) : FVector(0, 0, 130));
		Arm->SetRelativeRotation(FRotator(View == 2 ? -2 : View == 1 ? -20 : -11, 0, 0));
	}
}

void ADriveCar::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);
	if (!Game) return;
	ReadKeys(DeltaSeconds);
	Shown += DeltaSeconds;
	NoticeLeft = FMath::Max(0.0f, NoticeLeft - DeltaSeconds);
	Left += FMath::Min(double(DeltaSeconds), 0.2);
	while (Left >= Tick20) { Before = Game->Me; for (int32 i = 0; i < TrafficBefore.Num(); i++) TrafficBefore[i] = Game->Others[i].At; for (int32 i = 0; i < PeopleBefore.Num() && i < int32(Game->Walkers.size()); i++) PeopleBefore[i] = Game->Walkers[i].At; Game->Step(Tick20); Left -= Tick20; }
	const double Part = Left / Tick20;                                 // the picture runs smoother than the 20 steps a second
	const unmarked::Ego& Now = Game->Me;
	const double Heading = Before.heading + unmarked::Wrap(Now.heading - Before.heading) * Part;
	SetActorLocationAndRotation(ToUnreal(FMath::Lerp(Before.x, Now.x, Part), FMath::Lerp(Before.y, Now.y, Part)),
		FRotator(FMath::Clamp(Now.a * 0.25, -1.6, 1.0), -FMath::RadiansToDegrees(Heading), 0));
	MoveTraffic(Part);
	MovePeople(Part);
	static int32 Touched = 0;
	static const bool Report = FParse::Param(FCommandLine::Get(), TEXT("Report"));        // for test drives: one line with the result, then the end
	if (Report && Game->Bumps > Touched)
	{
		Touched = Game->Bumps; double Near = 1e9; FString What;          // the nearest one is the one touched
		auto Look = [&](const unmarked::Pose& At, int32 Kind, double Speed, const TCHAR* Who) { const double D = std::hypot(At.x - Game->Me.x, At.y - Game->Me.y); if (D < Near) { Near = D; What = FString::Printf(TEXT("%s kind %d at %.1f m/s"), Who, Kind, Speed); } };
		for (const auto& O : Game->Others) Look(O.At, int32(O.What), O.V, TEXT("vehicle"));
		for (const auto& W : Game->Walkers) Look(W.At, int32(W.What), W.V, W.Dog ? TEXT("dog") : TEXT("walker"));
		UE_LOG(LogTemp, Display, TEXT("TOUCH %s after %.0f s at x %.1f y %.1f, own speed %.1f m/s: %s, centres %.1f m apart"), *UGameplayStatics::GetCurrentLevelName(this, true), Game->Time, Game->Me.x, Game->Me.y, Game->Me.v, *What, Near);
	}
	if (Report && (Game->Arrived || Game->Time > 600))
	{
		UE_LOG(LogTemp, Display, TEXT("DRIVE %s arrived %d time %.0f touches %d"), *UGameplayStatics::GetCurrentLevelName(this, true), Game->Arrived, Game->Time, Game->Bumps);
		FPlatformMisc::RequestExit(false);
	}
}

void ADriveWords::DrawHUD()
{
	Super::DrawHUD();
	const ADriveCar* Car = Cast<ADriveCar>(GetOwningPawn());
	if (!Car || !Car->Game || !Canvas) return;
	const unmarked::Drive& Game = *Car->Game;
	const float Wide = Canvas->ClipX, High = Canvas->ClipY, Size = High / 900;
	UFont* Big = GEngine->GetLargeFont();
	auto Write = [&](const FString& Words, float X, float Y, float Scale, const FLinearColor& Colour)
	{
		DrawText(Words, FLinearColor(0, 0, 0, 0.7f), X + 2 * Size, Y + 2 * Size, Big, Scale * Size);
		DrawText(Words, Colour, X, Y, Big, Scale * Size);
	};
	const FLinearColor White(1, 1, 1), Green(0.35f, 1, 0.55f), Amber(1, 0.75f, 0.3f);
	Write(FString::Printf(TEXT("%d km/h"), FMath::RoundToInt32(FMath::Abs(Game.Me.v) * 3.6)), 40 * Size, High - 120 * Size, 3, White);
	Write(Game.Auto ? TEXT("AUTOMATIC") : TEXT("MANUAL"), 40 * Size, High - 60 * Size, 1.6f, Game.Auto ? Green : Amber);
	if (Game.Bumps) Write(FString::Printf(TEXT("Touched others: %d"), Game.Bumps), 40 * Size, High - 160 * Size, 1.3f, Amber);
	if (Car->Shown < 12) Write(TEXT("W A S D drive   Space handbrake   M automatic or manual   C view   R restart   N next road"), 40 * Size, 30 * Size, 1.2f, White);
	Write(UTF8_TO_TCHAR(Game.Name()), 40 * Size, High - 26 * Size, 0.9f, White);
	if (Car->Shown < 12) Write(TEXT("Map data (c) OpenStreetMap contributors"), Wide - 340 * Size, High - 26 * Size, 0.8f, White);      // its licence asks for this line
	DrawRect(FLinearColor(0, 0, 0, 0.45f), Wide - 340 * Size, High - 50 * Size, 300 * Size, 10 * Size);
	DrawRect(Green, Wide - 340 * Size, High - 50 * Size, 300 * Size * float(Game.Progress()), 10 * Size);
	const FString Middle = Game.Arrived ? FString::Printf(TEXT("Arrived in %d s. Press R to drive again"), FMath::RoundToInt32(Game.Time)) : Car->NoticeLeft > 0 ? Car->Notice : FString();
	if (!Middle.IsEmpty()) Write(Middle, Wide / 2 - Middle.Len() * 9.5f * Size, High * 0.3f, 2, White);
}
