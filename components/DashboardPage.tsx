import { FlowCanvas } from "@/components/FlowCanvas";
import { oceanCurrentData } from "@/lib/ocean-current-data";

export function DashboardPage() {
  return <FlowCanvas data={oceanCurrentData} hour={12} layer="speed" schemeIndex={0} />;
}
