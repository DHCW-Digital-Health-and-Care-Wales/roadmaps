import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"

export const roadmap = createTestRoadmap("producta", "Product A", {
  vision: { en: "A vision", cy: "Gweledigaeth" },
})

export const first = createTestRoadmapItem("First", { id: "firstidx" })
export const second = createTestRoadmapItem("Second")
