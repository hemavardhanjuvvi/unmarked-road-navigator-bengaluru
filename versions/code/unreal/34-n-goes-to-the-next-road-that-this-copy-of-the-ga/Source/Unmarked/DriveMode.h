// The playable game: a car you drive or that drives itself, a camera behind it, and the words on the screen.
#pragma once
#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "GameFramework/HUD.h"
#include "Engine/GameInstance.h"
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
	float Shown = 0;                                                    // seconds since the level began; the help goes after 12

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
	/** Everyone on foot, the animals too: one body each, which wears the next pose of its figure as it walks. */
	struct FFigure { FName Kind; TArray<UStaticMesh*> Poses; };
	TArray<FFigure> Figures;
	UPROPERTY() TArray<TObjectPtr<UStaticMeshComponent>> People;
	TArray<int32> PeopleLook;
	TArray<unmarked::Pose> PeopleBefore;
	void PutPeople();
	void MovePeople(double Part);
	UStaticMeshComponent* Body(UStaticMesh* Mesh);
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

/** Starts on the road the page asks for (index.html?args=/Game/Bengaluru/BrigadeRoad). */
UCLASS()
class UStreetGame : public UGameInstance
{
	GENERATED_BODY()
public:
	virtual void Init() override;
};
