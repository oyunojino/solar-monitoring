package dev.solarmonitoring.domain.plant;

/** 검사를 통과한 발전소 기본 정보·계약 (PLNT-003). unitPrice는 고정가격계약만 있다. */
public record PlantInput(
    String name,
    String region,
    double capacityKw,
    String installedOn,
    GridType gridType,
    ContractType contractType,
    Double unitPrice,
    double recWeight) {}
