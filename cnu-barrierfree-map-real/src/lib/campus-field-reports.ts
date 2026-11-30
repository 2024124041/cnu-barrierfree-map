import reportText from './campus-field-reports.json?raw';
import type { FieldMapNote, NetworkFieldData, OsmTags, WalkingNetwork } from './routing-types';

type CampusFieldReports = NetworkFieldData & {
  version: 1;
  extraNodes: WalkingNetwork['nodes'];
  extraWays: WalkingNetwork['ways'];
  nodeOverrides: Array<{ id: number; tags: OsmTags }>;
  mapNotes: FieldMapNote[];
};

const reports = JSON.parse(reportText) as CampusFieldReports;
export const fieldReportDate = reports.reportedAt;
export const fieldMapNotes = reports.mapNotes;

/**
 * Add locally maintained user reports without rewriting the OSM source file.
 * Newly traced geometry is explicitly tagged cnu:source=field-report. It never
 * receives wheelchair=yes simply because a ramp or crossing was mentioned.
 * See docs/field-reports.md for the source, registration and known gaps.
 */
export function applyCampusFieldReports(network: WalkingNetwork): WalkingNetwork {
  if (reports.version !== 1) throw new Error('Unsupported field report version');
  const overrides = new Map(reports.nodeOverrides.map(item => [item.id, item.tags]));
  const presentNodes = new Set(network.nodes.map(node => node.id));
  const presentWays = new Set(network.ways.map(way => way.id));
  if (reports.extraWays.some(way => presentWays.has(way.id))) throw new Error('Field way ID conflicts with source');
  const nodes = network.nodes.map(node => overrides.has(node.id)
    ? { ...node, tags: { ...node.tags, ...overrides.get(node.id) } } : node);
  for (const node of reports.extraNodes) {
    if (presentNodes.has(node.id)) {
      const existing = network.nodes.find(item => item.id === node.id)!;
      if (Math.abs(existing.lat - node.lat) > 1e-7 || Math.abs(existing.lng - node.lng) > 1e-7) throw new Error('Field anchor conflicts with source');
      continue;
    }
    nodes.push(overrides.has(node.id) ? { ...node, tags: { ...node.tags, ...overrides.get(node.id) } } : node);
    presentNodes.add(node.id);
  }
  return {
    ...network,
    nodes,
    ways: [...network.ways, ...reports.extraWays],
    fieldData: { reportedAt: reports.reportedAt, sourceLabel: reports.sourceLabel,
      observations: reports.observations, guides: reports.guides },
  };
}
