#!/usr/bin/env python3
"""Compile a bounded OSM XML extract into the website's routing snapshot.

This performs no network calls. Obtain one current extract from a permitted OSM
data source, keep its retrieval timestamp, then run:

  python3 scripts/build-walking-network.py --input /path/to/extract.osm \
    --retrieved-at 2026-11-30T06:10:19Z \
    --source 'https://api.openstreetmap.org/api/0.6/map?bbox=127.335,36.358,127.358,36.383'

The compiler preserves original node identity and way order. It never joins
nearby nodes, traces photographs, infers accessible paths, or creates links.
Routing policy belongs to the TypeScript routing engine, not this extraction script.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import xml.etree.ElementTree as ET


BBOX = [[36.358, 127.335], [36.383, 127.358]]
TAG_KEYS = {
    "highway", "name", "name:en", "ref", "access", "foot", "wheelchair",
    "bicycle", "horse", "motorroad", "motor_vehicle", "vehicle", "oneway",
    "barrier", "locked", "entrance", "door", "opening_hours", "service",
    "surface", "smoothness", "incline", "width", "maxwidth", "maxwidth:physical",
    "est_width", "kerb", "height", "step_count", "conveying", "ramp",
    "tactile_paving", "sidewalk", "footway", "crossing", "crossing_ref",
    "traffic_signals", "segregated", "lit", "bridge", "tunnel", "layer",
    "ford", "hazard", "indoor", "level", "area", "building", "construction",
    "proposed", "disused", "abandoned", "informal", "trail_visibility",
    "sac_scale", "tracktype", "description", "note", "check_date", "survey:date",
}
TAG_PREFIXES = (
    "access:", "foot:", "wheelchair:", "oneway:foot", "sidewalk:", "kerb:",
    "ramp:", "crossing:", "barrier:", "width:", "incline:", "tactile_paving:",
    "traffic_signals:", "construction:", "disused:", "abandoned:", "proposed:",
)


def raw_tags(element: ET.Element) -> dict[str, str]:
    return {tag.attrib["k"]: tag.attrib["v"] for tag in element.findall("tag")}


def routing_tags(tags: dict[str, str]) -> dict[str, str]:
    return {
        key: value for key, value in sorted(tags.items())
        if key in TAG_KEYS or key.startswith(TAG_PREFIXES)
    }


def compile_snapshot(raw: bytes, source: str, retrieved_at: str) -> dict:
    root = ET.fromstring(raw)
    if root.tag != "osm":
        raise ValueError("Expected OSM XML, not an error page or another format")
    all_nodes = {int(node.attrib["id"]): node for node in root.findall("node")}
    ways = []
    referenced = set()
    for way in root.findall("way"):
        tags = raw_tags(way)
        # A building outline is not a pedestrian path. Retain other highway
        # classes (including area=yes) so the router can apply explicit policy.
        if "highway" not in tags or tags.get("building", "no") != "no":
            continue
        ids = [int(nd.attrib["ref"]) for nd in way.findall("nd")]
        if len(ids) < 2:
            continue
        if any(node_id not in all_nodes for node_id in ids):
            raise ValueError(f"Incomplete node references on OSM way {way.attrib['id']}")
        ways.append({"id": int(way.attrib["id"]), "nodes": ids, "tags": routing_tags(tags)})
        referenced.update(ids)

    # Keep mapped entrances even when no path reaches them. They remain isolated
    # nodes, never silently converted into links to a road.
    for node_id, node in all_nodes.items():
        tags = raw_tags(node)
        if "entrance" in tags or "barrier" in tags:
            referenced.add(node_id)
    nodes = [
        {"id": node_id, "lat": float(all_nodes[node_id].attrib["lat"]),
         "lng": float(all_nodes[node_id].attrib["lon"]),
         "tags": routing_tags(raw_tags(all_nodes[node_id]))}
        for node_id in sorted(referenced)
    ]
    pedestrian_restrictions = []
    for relation in root.findall("relation"):
        tags = raw_tags(relation)
        if tags.get("type") == "restriction" and any(
            key.startswith("restriction:foot") for key in tags
        ):
            pedestrian_restrictions.append(relation.attrib["id"])
    if pedestrian_restrictions:
        raise ValueError(
            "This extract contains pedestrian turn-restriction relations. "
            "Implement them before replacing the snapshot: " + ", ".join(pedestrian_restrictions)
        )
    if not ways or not nodes:
        raise ValueError("Extract has no routing data")
    return {
        "version": 1,
        "retrievedAt": retrieved_at,
        "source": source,
        "sourceSha256": hashlib.sha256(raw).hexdigest(),
        "license": "ODbL-1.0",
        "attribution": "© OpenStreetMap contributors",
        "bounds": BBOX,
        "nodes": nodes,
        "ways": sorted(ways, key=lambda way: way["id"]),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--retrieved-at", required=True)
    parser.add_argument("--source", required=True)
    parser.add_argument("--output", type=Path,
                        default=Path(__file__).resolve().parents[1] / "src/lib/campus-walking-network.json")
    args = parser.parse_args()
    snapshot = compile_snapshot(args.input.read_bytes(), args.source, args.retrieved_at)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(snapshot, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(json.dumps({"output": str(args.output), "nodes": len(snapshot["nodes"]),
                      "ways": len(snapshot["ways"]), "sourceSha256": snapshot["sourceSha256"]}))


if __name__ == "__main__":
    main()
