"use client";

import { type FormEvent, useState } from "react";
import { ApiError } from "@/api/client";
import { Button, Input, Select } from "@/components/ui";
import { periodKey } from "@/domain/monitoring/period";
import {
  checkPlantDraft,
  CONTRACT_TYPE_LABEL,
  CONTRACT_TYPES,
  GRID_TYPE_LABEL,
  GRID_TYPES,
  type PlantDraft,
  type PlantDraftErrors,
  type PlantInput,
} from "@/domain/plant/profile";
import { FormField } from "./FormField";

type PlantFormProps = {
  /** 폼 이름(화면낭독기): "햇살1발전소 기본 정보", "발전소 등록" */
  label: string;
  initial: PlantDraft;
  /** 다른 발전소 이름(중복 검사) */
  takenNames: readonly string[];
  submitLabel: string;
  onSubmit: (input: PlantInput) => Promise<unknown>;
  /** 취소: 없으면 처음 값으로 되돌린다. */
  onCancel?: () => void;
  /** 저장 뒤 알림 */
  doneMessage: string;
};

/** 발전소 기본 정보·계약 입력 (PLNT-003). 저장할 때 검사하고, 그 뒤로는 고칠 때마다 다시 검사한다. */
export function PlantForm({
  label,
  initial,
  takenNames,
  submitLabel,
  onSubmit,
  onCancel,
  doneMessage,
}: PlantFormProps) {
  const [draft, setDraft] = useState(initial);
  const [checked, setChecked] = useState(false);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(
    null,
  );
  const today = periodKey("day", new Date());
  const check = (d: PlantDraft) => checkPlantDraft(d, { today, takenNames });
  const current = check(draft);
  const errors: PlantDraftErrors = checked && !current.ok ? current.errors : {};

  const set = <K extends keyof PlantDraft>(key: K, value: PlantDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setResult(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setChecked(true);
    const r = check(draft);
    if (!r.ok) {
      setResult({ ok: false, message: "입력 값을 확인하세요." });
      return;
    }
    setPending(true);
    try {
      await onSubmit(r.input);
      setChecked(false);
      setResult({ ok: true, message: doneMessage });
    } catch (err) {
      setResult({
        ok: false,
        message:
          err instanceof ApiError
            ? err.message
            : "저장하지 못했습니다. 다시 시도하세요.",
      });
    } finally {
      setPending(false);
    }
  };

  const cancel = () => {
    if (onCancel) return onCancel();
    setDraft(initial);
    setChecked(false);
    setResult(null);
  };

  const spot = draft.contractType === "spot";
  return (
    <form
      aria-label={label}
      noValidate
      onSubmit={submit}
      className="flex flex-col gap-4"
    >
      <div className="grid grid-cols-2 gap-x-4 gap-y-3.5 max-sm:grid-cols-1">
        <FormField label="발전소명" error={errors.name}>
          {(p) => (
            <Input
              {...p}
              value={draft.name}
              maxLength={40}
              onChange={(e) => set("name", e.target.value)}
            />
          )}
        </FormField>
        <FormField
          label="위치"
          error={errors.region}
          hint={
            errors.region ? undefined : "시·도와 시·군·구 (예: 전남 해남군)"
          }
        >
          {(p) => (
            <Input
              {...p}
              value={draft.region}
              maxLength={50}
              onChange={(e) => set("region", e.target.value)}
            />
          )}
        </FormField>
        <FormField label="설비용량 (kW)" error={errors.capacityKw}>
          {(p) => (
            <Input
              {...p}
              inputMode="decimal"
              value={draft.capacityKw}
              onChange={(e) => set("capacityKw", e.target.value)}
            />
          )}
        </FormField>
        <FormField label="준공일" error={errors.installedOn}>
          {(p) => (
            <Input
              {...p}
              type="date"
              max={today}
              value={draft.installedOn}
              onChange={(e) => set("installedOn", e.target.value)}
            />
          )}
        </FormField>
        <FormField label="계통 연계 방식">
          {(p) => (
            <Select
              {...p}
              value={draft.gridType}
              onChange={(e) =>
                set("gridType", e.target.value as PlantDraft["gridType"])
              }
            >
              {GRID_TYPES.map((t) => (
                <option key={t} value={t}>
                  {GRID_TYPE_LABEL[t]}
                </option>
              ))}
            </Select>
          )}
        </FormField>
        <FormField label="계약유형">
          {(p) => (
            <Select
              {...p}
              value={draft.contractType}
              onChange={(e) =>
                set(
                  "contractType",
                  e.target.value as PlantDraft["contractType"],
                )
              }
            >
              {CONTRACT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {CONTRACT_TYPE_LABEL[t]}
                </option>
              ))}
            </Select>
          )}
        </FormField>
        <FormField
          label="계약 단가 (원/kWh)"
          error={spot ? undefined : errors.unitPrice}
          hint={spot ? "현물 계약은 SMP에 따라 단가가 바뀝니다." : undefined}
        >
          {(p) => (
            <Input
              {...p}
              inputMode="decimal"
              disabled={spot}
              value={spot ? "" : draft.unitPrice}
              placeholder={spot ? "SMP 연동" : undefined}
              onChange={(e) => set("unitPrice", e.target.value)}
            />
          )}
        </FormField>
        <FormField label="REC 가중치" error={errors.recWeight}>
          {(p) => (
            <Input
              {...p}
              inputMode="decimal"
              value={draft.recWeight}
              onChange={(e) => set("recWeight", e.target.value)}
            />
          )}
        </FormField>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <p
          role={result?.ok === false ? "alert" : "status"}
          className={
            result?.ok ? "mr-auto text-sm text-ok" : "mr-auto text-sm text-cr"
          }
        >
          {result && (result.ok ? "✓ " : "! ")}
          {result?.message}
        </p>
        <Button type="button" onClick={cancel} disabled={pending}>
          취소
        </Button>
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "저장 중…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
