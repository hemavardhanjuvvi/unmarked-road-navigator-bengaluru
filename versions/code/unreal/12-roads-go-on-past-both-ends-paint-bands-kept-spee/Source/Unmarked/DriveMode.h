// The playable game: a car you drive or that drives itself, a camera behind it, and the words on the screen.
#pragma once
#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "GameFramework/HUD.h"
#include "GameFramework/Pawn.h"
#include "Templates/UniquePtr.h"
THIRD_PARTY_INCLUDES_START
#include "Drive.h"
THIRD_PARTY_INCLUDES_END
#include "DriveMode.generated.h"

class UCameraComponent;
class USpringArmComponent;
class UStaticMeshComponent;

/** The car. Its body is every actor in the level that has the tag "Car". */
UCLASS()
class ADriveCar : public APawn
{
	GENERATED_BODY()

public:
	ADriveCar();
	virtual void BeginPlay() override;
	virtual void Tick(float DeltaSeconds) override;

	TUniquePtr<unmarked::Drive> Game;
	FString Notice;
	float NoticeLeft = 0;

private:
	void PutTraffic();
	void MoveTraffic(double Part);
	void ReadKeys(float DeltaSeconds);
	void Say(const FString& Words) { Notice = Words; NoticeLeft = 3; }

	UPROPERTY() TObjectPtr<USpringArmComponent> Arm;
	UPROPERTY() TObjectPtr<UCameraComponent> Camera;
	unmarked::Ego Before;
	double Left = 0;
	UPROPERTY() TArray<TObjectPtr<UStaticMeshComponent>> Traffic;      // one for each of Game->Others, in the same order
	TArray<unmarked::Pose> TrafficBefore;
	int32 View = 0, Road = 0;
};

UCLASS()
class ADriveWords : public AHUD
{
	GENERATED_BODY()

public:
	virtual void DrawHUD() override;
};

UCLASS()
class ADriveMode : public AGameModeBase
{
	GENERATED_BODY()

public:
	ADriveMode();
};
