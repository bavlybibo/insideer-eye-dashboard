import { createNetworkProducerHandler } from "@/services/network-sensor/producer-handler";
export const runtime = "nodejs";
export const POST = createNetworkProducerHandler("observations");
