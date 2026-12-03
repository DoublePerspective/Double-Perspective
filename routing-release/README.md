# Canada motorcycle-routing data

105 tiles, 105,703,289 bytes total. Each province downloads the tiles it needs; neighbouring provinces share installed tiles.

Prepared locally from the same Canada OSM snapshot as the app's road map. Motor roads and road ferries are included. Singletrack and foot/cycle paths are excluded. Motorcycle access, one-way roads and node-based turn restrictions are applied. More-specific motorcycle turn restrictions override general vehicle restrictions; motorcar exceptions do not grant motorcycle access. Conditional turn restrictions are conservatively applied at all times. Road data is incomplete and is not a current road-condition or access-permit guarantee. This graph does not contain street-name text.

SHA-256 and exact sizes for every tile are in catalog.json. Lookup version 11.2; BRouter core pinned to ff7b616df988dbd82c9869368638065a7595b11d (MIT). No hosted route-calculation API is used.

Data: © OpenStreetMap contributors, ODbL 1.0; see LICENCE.txt. Source extract: https://download.geofabrik.de/north-america/canada.html
