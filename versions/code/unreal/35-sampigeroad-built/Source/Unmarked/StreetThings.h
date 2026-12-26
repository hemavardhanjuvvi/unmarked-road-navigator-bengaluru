#pragma once
#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "StreetThings.generated.h"

class UInstancedStaticMeshComponent;
class UStaticMesh;

/** Many copies of one shape, drawn together: carts, parked bikes, air conditioners. build_street.py fills it in the editor and it is saved with the level. */
UCLASS()
class UNMARKED_API AStreetThings : public AActor
{
	GENERATED_BODY()

public:
	AStreetThings();
	UFUNCTION(BlueprintCallable, Category = "Street")
	void Fill(UStaticMesh* Mesh, const TArray<FTransform>& Places, float SeenWithin);

	UPROPERTY(VisibleAnywhere, Category = "Street")
	TObjectPtr<UInstancedStaticMeshComponent> Things;
};
