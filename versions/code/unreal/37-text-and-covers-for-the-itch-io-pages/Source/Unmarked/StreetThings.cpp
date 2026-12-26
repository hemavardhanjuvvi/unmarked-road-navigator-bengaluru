#include "StreetThings.h"
#include "Components/HierarchicalInstancedStaticMeshComponent.h"

AStreetThings::AStreetThings()
{
	Things = CreateDefaultSubobject<UHierarchicalInstancedStaticMeshComponent>(TEXT("Things"));
	RootComponent = Things;
	Things->SetMobility(EComponentMobility::Static);
	Things->SetCollisionEnabled(ECollisionEnabled::NoCollision);
}

void AStreetThings::Fill(UStaticMesh* Mesh, const TArray<FTransform>& Places, float SeenWithin)
{
	Modify();
	Things->Modify();
	Things->ClearInstances();
	Things->SetStaticMesh(Mesh);
	Things->SetCullDistances(int32(SeenWithin * 0.85f), int32(SeenWithin));
	Things->AddInstances(Places, false, true);
}
