"use client";

import { useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";
import { ApiError } from "@/api/client";
import {
  injectSimulator,
  setSimWeather,
  startSimulator,
  stopSimulator,
} from "@/api/simulator";
import type { SimInjectionRecord, SimPlant } from "@/api/types";
import {
  Button,
  cn,
  DataTable,
  Dialog,
  ErrorState,
  Input,
  Loading,
  Panel,
  Select,
  StatusBadge,
} from "@/components/ui";
import {
  checkDuration,
  INJECTION_STATUS_LABEL,
  INJECTION_TYPE_LABEL,
  type InjectionTarget,
  type InjectionType,
  SIM_WEATHER_LABEL,
  SIM_WEATHERS,
  type SimWeather,
  targetName,
  typesFor,
} from "@/domain/simulator/rules";
import { FormField } from "@/features/plant-admin/FormField";
import { formatClock } from "@/lib/format";
import { useInjections, useSimulator } from "./queries";

type Notice = { ok: boolean; message: string };
const errorText = (err: unknown) =>
  err instanceof ApiError
    ? err.message
    : "처리하지 못했습니다. 다시 시도하세요.";

function NoticeLine({ notice }: { notice: Notice | null }) {
  return (
    <p
      role={notice?.ok === false ? "alert" : "status"}
      className={cn("mt-2 min-h-5 text-sm", notice?.ok ? "text-ok" : "text-cr")}
    >
      {notice && `${notice.ok ? "✓" : "!"} ${notice.message}`}
    </p>
  );
}

/** 대상 선택 값: "inv-4", "rtu" */
const targetKey = (t: InjectionTarget) =>
  t.kind === "rtu" ? "rtu" : `inv-${t.inverter}`;
const parseTarget = (key: string): InjectionTarget =>
  key === "rtu"
    ? { kind: "rtu" }
    : { kind: "inverter", inverter: Number(key.slice(4)) };

/** 가상 발전소 설정과 시작·정지 (SIM-001, 003) */
function PlantSettings({
  plants,
  plant,
  intervalSec,
  onSelect,
}: {
  plants: readonly SimPlant[];
  plant: SimPlant;
  intervalSec: number;
  onSelect: (plantId: string) => void;
}) {
  const client = useQueryClient();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [confirmStop, setConfirmStop] = useState(false);
  const [pending, setPending] = useState(false);

  const run = async (action: () => Promise<unknown>, message: string) => {
    setPending(true);
    try {
      await action();
      setNotice({ ok: true, message });
      // 정지·날씨는 모니터링·알람 값도 바꾼다.
      await client.invalidateQueries();
    } catch (err) {
      setNotice({ ok: false, message: errorText(err) });
    } finally {
      setPending(false);
    }
  };

  return (
    <Panel title="가상 발전소 설정">
      <div className="grid gap-x-4 gap-y-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <FormField label="가상 발전소">
          {(p) => (
            <Select
              {...p}
              value={plant.plantId}
              onChange={(e) => {
                setNotice(null);
                onSelect(e.target.value);
              }}
            >
              {plants.map((x) => (
                <option key={x.plantId} value={x.plantId}>
                  {x.plantName}
                </option>
              ))}
            </Select>
          )}
        </FormField>
        <div className="flex flex-col gap-1.5">
          <span className="text-xs text-mu">설비 구성</span>
          <span className="flex min-h-9 items-center font-semibold">
            인버터 {plant.inverterCount} · {plant.rtuName} · 일사량계 1
          </span>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-xs text-mu">데이터 생성 주기</span>
          <span className="flex min-h-9 items-center font-semibold">
            {intervalSec}초({intervalSec / 60}분)
          </span>
          <span className="text-xs text-mu">
            가짜 데이터는 5분 계측 기준입니다. 주기는 백엔드 시뮬레이터에서
            설정합니다.
          </span>
        </div>
        <FormField label="날씨 조건" hint="바꾼 시각 이후 일사량에 반영됩니다.">
          {(p) => (
            <Select
              {...p}
              value={plant.weather}
              disabled={pending}
              onChange={(e) => {
                const w = e.target.value as SimWeather;
                run(
                  () => setSimWeather(plant.plantId, w),
                  `날씨 조건을 바꿨습니다: ${SIM_WEATHER_LABEL[w]}`,
                );
              }}
            >
              {SIM_WEATHERS.map((w) => (
                <option key={w} value={w}>
                  {SIM_WEATHER_LABEL[w]}
                </option>
              ))}
            </Select>
          )}
        </FormField>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-ln pt-4">
        <StatusBadge tone={plant.running ? "ok" : "neutral"}>
          {plant.running ? "실행 중" : "정지"}
        </StatusBadge>
        <span className="text-sm">
          {plant.running
            ? `${intervalSec / 60}분마다 데이터 생성${plant.since ? ` · ${formatClock(plant.since, { seconds: true })}에 시작` : ""}`
            : `데이터 생성 멈춤 · ${formatClock(plant.since!, { seconds: true })}에 정지`}
        </span>
        <Button
          variant={plant.running ? "default" : "primary"}
          className="ml-auto"
          disabled={pending}
          onClick={() =>
            plant.running
              ? setConfirmStop(true)
              : run(
                  () => startSimulator(plant.plantId),
                  `시뮬레이터를 시작했습니다: ${plant.plantName}`,
                )
          }
        >
          {plant.running ? "시뮬레이터 정지" : "시뮬레이터 시작"}
        </Button>
      </div>
      <NoticeLine notice={notice} />
      {confirmStop && (
        <Dialog
          title="시뮬레이터 정지"
          description={`${plant.plantName} 데이터 생성을 멈출까요? 수신이 멈춰 통신 비정상(OLD)이 되고, 10분 뒤 통신 두절 알람이 생깁니다.`}
          onClose={() => setConfirmStop(false)}
        >
          <div className="flex justify-end gap-2">
            <Button onClick={() => setConfirmStop(false)}>취소</Button>
            <Button
              variant="primary"
              onClick={() => {
                setConfirmStop(false);
                run(
                  () => stopSimulator(plant.plantId),
                  `시뮬레이터를 정지했습니다: ${plant.plantName}`,
                );
              }}
            >
              정지
            </Button>
          </div>
        </Dialog>
      )}
    </Panel>
  );
}

/** 이상 상황 주입과 이력 (SIM-002) */
function Injection({ plant }: { plant: SimPlant }) {
  const client = useQueryClient();
  const history = useInjections();
  const [target, setTarget] = useState<InjectionTarget>(
    plant.inverterCount ? { kind: "inverter", inverter: 1 } : { kind: "rtu" },
  );
  const [type, setType] = useState<InjectionType>(typesFor(target)[0]);
  const [minutes, setMinutes] = useState("10");
  const [checked, setChecked] = useState(false);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const duration = checkDuration(minutes);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setChecked(true);
    if (!duration.ok) return;
    setPending(true);
    try {
      const r = await injectSimulator({
        plantId: plant.plantId,
        target,
        type,
        minutes: duration.minutes,
      });
      setNotice({
        ok: true,
        message: `주입했습니다: ${r.targetName} ${INJECTION_TYPE_LABEL[r.type]}, ${formatClock(r.endsAt)}까지`,
      });
      setChecked(false);
      await client.invalidateQueries();
    } catch (err) {
      setNotice({ ok: false, message: errorText(err) });
    } finally {
      setPending(false);
    }
  };

  const types = typesFor(target);
  return (
    <Panel title="이상 상황 주입">
      <form
        aria-label="이상 상황 주입"
        noValidate
        onSubmit={submit}
        className="flex flex-wrap items-start gap-3"
      >
        <FormField label="대상" className="w-40">
          {(p) => (
            <Select
              {...p}
              value={targetKey(target)}
              onChange={(e) => {
                const t = parseTarget(e.target.value);
                setTarget(t);
                if (!typesFor(t).includes(type)) setType(typesFor(t)[0]);
              }}
            >
              {Array.from({ length: plant.inverterCount }, (_, k) => (
                <option key={k} value={`inv-${k + 1}`}>
                  {targetName({ kind: "inverter", inverter: k + 1 })}
                </option>
              ))}
              <option value="rtu">{plant.rtuName}</option>
            </Select>
          )}
        </FormField>
        <FormField
          label="유형"
          className="w-40"
          hint={
            target.kind === "rtu" ? "장애는 인버터만 주입합니다." : undefined
          }
        >
          {(p) => (
            <Select
              {...p}
              value={type}
              onChange={(e) => setType(e.target.value as InjectionType)}
            >
              {types.map((t) => (
                <option key={t} value={t}>
                  {INJECTION_TYPE_LABEL[t]}
                </option>
              ))}
            </Select>
          )}
        </FormField>
        <FormField
          label="지속 시간 (분)"
          className="w-36"
          error={checked && !duration.ok ? duration.error : undefined}
        >
          {(p) => (
            <Input
              {...p}
              inputMode="numeric"
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
            />
          )}
        </FormField>
        <Button
          type="submit"
          variant="primary"
          className="mt-5.5"
          disabled={pending}
        >
          주입 실행
        </Button>
      </form>
      <NoticeLine notice={notice} />
      <div className="mt-2">
        {history.isPending ? (
          <Loading />
        ) : history.isError ? (
          <ErrorState onRetry={() => history.refetch()} />
        ) : (
          <DataTable<SimInjectionRecord>
            caption="주입 이력"
            columns={[
              {
                key: "at",
                header: "시각",
                align: "left",
                cell: (r) => formatClock(r.startedAt, { seconds: true }),
              },
              {
                key: "plant",
                header: "발전소",
                align: "left",
                cell: (r) => r.plantName,
              },
              {
                key: "target",
                header: "대상",
                align: "left",
                cell: (r) => r.targetName,
              },
              {
                key: "type",
                header: "유형",
                align: "left",
                cell: (r) => INJECTION_TYPE_LABEL[r.type],
              },
              {
                key: "end",
                header: "종료 시각",
                cell: (r) => formatClock(r.endsAt, { seconds: true }),
              },
              {
                key: "status",
                header: "상태",
                align: "left",
                cell: (r) => (
                  <StatusBadge
                    tone={r.status === "running" ? "warning" : "neutral"}
                  >
                    {INJECTION_STATUS_LABEL[r.status]}
                  </StatusBadge>
                ),
              },
              {
                key: "by",
                header: "요청자",
                align: "left",
                cell: (r) => r.requestedBy,
              },
            ]}
            rows={history.data}
            rowKey={(r) => r.id}
            height="short"
            empty="주입 이력이 없습니다."
          />
        )}
      </div>
    </Panel>
  );
}

/** 시뮬레이터 탭 (SIM-001 ~ 003). 고른 발전소는 주소(?plant=)에 둔다. */
export function SimulatorTab() {
  const router = useRouter();
  const pathname = usePathname();
  const requested = useSearchParams().get("plant");
  const status = useSimulator();
  if (status.isPending) return <Loading />;
  if (status.isError) return <ErrorState onRetry={() => status.refetch()} />;
  const { plants, intervalSec } = status.data;
  const plant = plants.find((p) => p.plantId === requested) ?? plants[0];
  if (!plant)
    return <p className="text-mu">시뮬레이터로 다룰 발전소가 없습니다.</p>;
  return (
    <div className="flex flex-col gap-4">
      <PlantSettings
        plants={plants}
        plant={plant}
        intervalSec={intervalSec}
        onSelect={(id) =>
          router.replace(`${pathname}?${new URLSearchParams({ plant: id })}`, {
            scroll: false,
          })
        }
      />
      <Injection key={plant.plantId} plant={plant} />
    </div>
  );
}
