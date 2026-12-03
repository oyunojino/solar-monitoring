import { EmptyState, Panel } from "@/components/ui";

/** 아직 구현하지 않은 화면. 해당 단계에서 실제 화면으로 바뀐다. */
export function ComingSoon({ stage }: { stage: number }) {
  return (
    <Panel>
      <EmptyState>준비 중인 화면입니다. ({stage}단계에서 구현)</EmptyState>
    </Panel>
  );
}
