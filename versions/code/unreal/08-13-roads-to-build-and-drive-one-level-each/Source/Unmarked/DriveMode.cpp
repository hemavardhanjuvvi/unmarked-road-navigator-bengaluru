#include "DriveMode.h"
#include "Camera/CameraComponent.h"
#include "Engine/Canvas.h"
#include "Engine/Engine.h"
#include "GameFramework/PlayerController.h"
#include "GameFramework/SpringArmComponent.h"
#include "InputCoreTypes.h"
#include "Kismet/GameplayStatics.h"
#include "Modules/ModuleManager.h"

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
	Arm->bEnableRotationLag = true;
	Arm->CameraRotationLagSpeed = 5;
	Arm->bDoCollisionTest = false;
	Camera = CreateDefaultSubobject<UCameraComponent>(TEXT("Camera"));
	Camera->SetupAttachment(Arm);
	Camera->SetFieldOfView(78);
}

void ADriveCar::BeginPlay()
{
	Super::BeginPlay();
	const FString Level = UGameplayStatics::GetCurrentLevelName(this, true);
	Road = FindRoad(Level);
	Game = MakeUnique<unmarked::Drive>(Road);
	Before = Game->Me;
	TArray<AActor*> Parts;
	UGameplayStatics::GetAllActorsWithTag(this, TEXT("Car"), Parts);
	for (AActor* Part : Parts)
	{
		Part->SetActorEnableCollision(false);
		Part->AttachToComponent(RootComponent, FAttachmentTransformRules::SnapToTargetNotIncludingScale);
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
	if (Player->WasInputKeyJustPressed(EKeys::N)) UGameplayStatics::OpenLevel(this, FName(unmarked::Roads[(Road + 1) % unmarked::Roads.size()].Level));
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
	NoticeLeft = FMath::Max(0.0f, NoticeLeft - DeltaSeconds);
	Left += FMath::Min(double(DeltaSeconds), 0.2);
	while (Left >= Tick20) { Before = Game->Me; Game->Step(Tick20); Left -= Tick20; }
	const double Part = Left / Tick20;                                 // the picture runs smoother than the 20 steps a second
	const unmarked::Ego& Now = Game->Me;
	const double Heading = Before.heading + unmarked::Wrap(Now.heading - Before.heading) * Part;
	SetActorLocationAndRotation(ToUnreal(FMath::Lerp(Before.x, Now.x, Part), FMath::Lerp(Before.y, Now.y, Part)),
		FRotator(FMath::Clamp(Now.a * 0.25, -1.6, 1.0), -FMath::RadiansToDegrees(Heading), 0));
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
	Write(FString::Printf(TEXT("%d km/h"), FMath::RoundToInt(FMath::Abs(Game.Me.v) * 3.6)), 40 * Size, High - 120 * Size, 3, White);
	Write(Game.Auto ? TEXT("AUTOMATIC") : TEXT("MANUAL"), 40 * Size, High - 60 * Size, 1.6f, Game.Auto ? Green : Amber);
	Write(TEXT("W A S D drive   Space handbrake   M automatic or manual   C view   R restart   N next road"), 40 * Size, 30 * Size, 1.2f, White);
	Write(FString(UTF8_TO_TCHAR(Game.Name())) + TEXT(". independent project. Map data: OpenStreetMap contributors"), 40 * Size, High - 26 * Size, 0.9f, White);
	DrawRect(FLinearColor(0, 0, 0, 0.45f), Wide - 340 * Size, High - 50 * Size, 300 * Size, 10 * Size);
	DrawRect(Green, Wide - 340 * Size, High - 50 * Size, 300 * Size * float(Game.Progress()), 10 * Size);
	const FString Middle = Game.Arrived ? FString::Printf(TEXT("Arrived in %d s. Press R to drive again"), FMath::RoundToInt(Game.Time)) : Car->NoticeLeft > 0 ? Car->Notice : FString();
	if (!Middle.IsEmpty()) Write(Middle, Wide / 2 - Middle.Len() * 9.5f * Size, High * 0.3f, 2, White);
}
