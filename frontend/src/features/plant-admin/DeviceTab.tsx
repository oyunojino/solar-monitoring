"use client";

import { useQuery } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { ApiError } from "@/api/client";
import {
  createDevice,
  getDevices,
  linkDevice,
  unlinkDevice,
} from "@/api/plantAdmin";
import type { Device, DeviceQuery, PlantProfile } from "@/api/types";
import {
  Button,
  DataTable,
  Dialog,
  ErrorState,
  Input,
  Loading,
  Select,
  StatusBadge,
} from "@/components/ui";
import {
  checkDeviceDraft,
  DEVICE_TYPE_LABEL,
  DEVICE_TYPES,
  type DeviceDraft,
  type DeviceDraftErrors,
  type DeviceType,
  formatRated,
  isSensor,
} from "@/domain/equipment/devices";
import { FormField } from "./FormField";
import { useInvalidateAll } from "./queries";

type Link = NonNullable<DeviceQuery["link"]>;
type Notice = { ok: boolean; message: string };

const errorText = (err: unknown) =>
  err instanceof ApiError
    ? err.message
    : "처리하지 못했습니다. 다시 시도하세요.";

/** 설비 등록 창 (DEV-001). 등록한 설비는 미연결로 목록에 나온다. */
function RegisterDialog({
  onClose,
  onDone,
}: {
  onClose: () => void;
  onDone: (d: Device) => void;
}) {
  const [draft, setDraft] = useState<DeviceDraft>({
    type: "inverter",
    model: "",
    ratedKw: "",
  });
  const [checked, setChecked] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const current = checkDeviceDraft(draft);
  const errors: DeviceDraftErrors =
    checked && !current.ok ? current.errors : {};
  const set = (patch: Partial<DeviceDraft>) =>
    setDraft((d) => ({ ...d, ...patch }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setChecked(true);
    if (!current.ok) return;
    setPending(true);
    try {
      onDone(await createDevice(current.input));
    } catch (err) {
      setError(errorText(err));
      setPending(false);
    }
  };

  return (
    <Dialog
      title="설비 등록"
      description="등록한 설비는 미연결 상태로 목록에 추가됩니다."
      onClose={onClose}
    >
      <form
        aria-label="설비 등록"
        noValidate
        onSubmit={submit}
        className="flex flex-col gap-3.5"
      >
        <FormField label="종류">
          {(p) => (
            <Select
              {...p}
              value={draft.type}
              onChange={(e) => set({ type: e.target.value as DeviceType })}
            >
              {DEVICE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {DEVICE_TYPE_LABEL[t]}
                </option>
              ))}
            </Select>
          )}
        </FormField>
        <FormField label="모델" error={errors.model}>
          {(p) => (
            <Input
              {...p}
              value={draft.model}
              maxLength={40}
              onChange={(e) => set({ model: e.target.value })}
            />
          )}
        </FormField>
        {!isSensor(draft.type) && (
          <FormField label="정격 (kW)" error={errors.ratedKw}>
            {(p) => (
              <Input
                {...p}
                inputMode="decimal"
                value={draft.ratedKw}
                onChange={(e) => set({ ratedKw: e.target.value })}
              />
            )}
          </FormField>
        )}
        {error && (
          <p role="alert" className="text-sm text-cr">
            ! {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>취소</Button>
          <Button type="submit" variant="primary" disabled={pending}>
            등록
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** 연결 해제 확인 창 */
function UnlinkDialog({
  device,
  plantName,
  onClose,
  onConfirm,
}: {
  device: Device;
  plantName: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog
      title="설비 연결 해제"
      description={`${device.id}(${DEVICE_TYPE_LABEL[device.type]})를 ${plantName}에서 해제할까요? 해제한 설비는 미연결 설비가 됩니다.`}
      onClose={onClose}
    >
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>취소</Button>
        <Button variant="primary" onClick={onConfirm}>
          해제
        </Button>
      </div>
    </Dialog>
  );
}

/** 설비 관리 탭 (DEV-001 ~ 003): 이 발전소 설비와 미연결 설비. 관리자만 */
export function DeviceTab({ plant }: { plant: PlantProfile }) {
  const [type, setType] = useState<DeviceType | "">("");
  const [link, setLink] = useState<Link>("");
  const [registering, setRegistering] = useState(false);
  const [unlinking, setUnlinking] = useState<Device | null>(null);
  const [busyId, setBusyId] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const invalidate = useInvalidateAll();
  const devices = useQuery({
    queryKey: ["devices", plant.id, type, link],
    queryFn: () => getDevices({ plantId: plant.id, type, link }),
    // 필터를 바꾸는 동안 이전 목록을 두어 표가 깜박이지 않게 한다.
    placeholderData: (prev) => prev,
  });

  const run = async (
    device: Device,
    action: () => Promise<Device>,
    done: string,
  ) => {
    setBusyId(device.id);
    try {
      await action();
      setNotice({ ok: true, message: done });
      await invalidate();
    } catch (err) {
      setNotice({ ok: false, message: errorText(err) });
    } finally {
      setBusyId("");
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select
          aria-label="설비 종류"
          value={type}
          onChange={(e) => setType(e.target.value as DeviceType | "")}
        >
          <option value="">전체 종류</option>
          {DEVICE_TYPES.map((t) => (
            <option key={t} value={t}>
              {DEVICE_TYPE_LABEL[t]}
            </option>
          ))}
        </Select>
        <Select
          aria-label="연결 상태"
          value={link}
          onChange={(e) => setLink(e.target.value as Link)}
        >
          <option value="">전체</option>
          <option value="linked">연결</option>
          <option value="unlinked">미연결</option>
        </Select>
        <Button
          variant="primary"
          className="ml-auto"
          onClick={() => setRegistering(true)}
        >
          설비 등록
        </Button>
      </div>
      <p
        role={notice?.ok === false ? "alert" : "status"}
        className={notice?.ok ? "text-sm text-ok" : "text-sm text-cr"}
      >
        {notice && `${notice.ok ? "✓" : "!"} ${notice.message}`}
      </p>
      {devices.isPending ? (
        <Loading />
      ) : devices.isError ? (
        <ErrorState onRetry={() => devices.refetch()} />
      ) : (
        <DataTable<Device>
          caption={`${plant.name} 설비`}
          columns={[
            { key: "id", header: "설비 ID", align: "left", cell: (d) => d.id },
            {
              key: "type",
              header: "종류",
              align: "left",
              cell: (d) => DEVICE_TYPE_LABEL[d.type],
            },
            {
              key: "model",
              header: "모델",
              align: "left",
              cell: (d) => d.model,
            },
            {
              key: "rated",
              header: "정격",
              cell: (d) => formatRated(d.ratedKw),
            },
            {
              key: "plant",
              header: "연결 발전소",
              align: "left",
              cell: (d) =>
                d.plantName ?? <StatusBadge tone="neutral">미연결</StatusBadge>,
            },
            {
              key: "action",
              header: "관리",
              cell: (d) =>
                d.plantId ? (
                  <Button
                    aria-label={`${d.id} 연결 해제`}
                    disabled={busyId === d.id}
                    onClick={() => setUnlinking(d)}
                  >
                    해제
                  </Button>
                ) : (
                  <Button
                    aria-label={`${d.id} ${plant.name}에 연결`}
                    disabled={busyId === d.id}
                    onClick={() =>
                      run(
                        d,
                        () => linkDevice(d.id, plant.id),
                        `연결했습니다: ${d.id} → ${plant.name}`,
                      )
                    }
                  >
                    연결
                  </Button>
                ),
            },
          ]}
          rows={devices.data}
          rowKey={(d) => d.id}
          height="tall"
          empty="조건에 맞는 설비가 없습니다."
        />
      )}
      {registering && (
        <RegisterDialog
          onClose={() => setRegistering(false)}
          onDone={async (d) => {
            setRegistering(false);
            setNotice({
              ok: true,
              message: `설비를 등록했습니다: ${d.id}. [연결]을 눌러 발전소에 연결하세요.`,
            });
            await invalidate();
          }}
        />
      )}
      {unlinking && (
        <UnlinkDialog
          device={unlinking}
          plantName={plant.name}
          onClose={() => setUnlinking(null)}
          onConfirm={() => {
            const d = unlinking;
            setUnlinking(null);
            run(d, () => unlinkDevice(d.id), `연결을 해제했습니다: ${d.id}`);
          }}
        />
      )}
    </div>
  );
}
