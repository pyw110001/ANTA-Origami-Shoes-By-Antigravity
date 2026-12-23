# Waterbomb sole research

## Design and verification

The crease sketch uses the v2 shared-edge core. Check fold motion, intersections and extension beyond the outsole along the available folding path. Load the SVG or FOLD export in [Origami Simulator](https://amandaghassaei.com/projects/origami_simulator/). Red in the strain view shows deviation from the distance constraint. Check whether the target angle is attainable and how the structure unfolds on release.

Solid tuning uses the v3 block midsole. The v4 orientation rotates each block around its vertical axis relative to the original position. A block can override its zone angle. The pads resample both support meshes after rotation. Inset measures the horizontal movement needed for edge and neighbor clearance. Compare designs with the same load center and a target displacement of 4 mm.

Next, check self-intersection along the fold path. Compare flat compression of original and rotated blocks made of the same material. Record indenter shape, speed, travel, loading and unloading forces, and a side view at wall contact. [Kangaroo 2](https://www.grasshopper3d.com/group/kangaroo/page/kangaroo2-additional-examples) in Rhino can check form finding, volume and contact.

## Block midsole and prototype assumptions

[ANTA’s H1 release](https://www.prnewswire.com/news-releases/anta-fold-showcases-structural-innovation-at-paris-design-week-302881946.html) describes staggered six-crease Waterbomb units. The [side and outsole photographs](https://sg.anta.com/products/anta-fold-men) show triangular faces between the perimeter bands and the alignment of the openings. The model uses two rows of solid blocks with through windows. The central support, interfaces and stack heights are prototype assumptions.

The first sample uses a 280 × 105 mm outline, 4 mm margins, 32 mm heel stack, 24 mm forefoot stack and 3 mm rubber outsole. Each side has two heel, two midfoot and three forefoot blocks. Each STL has flat loading surfaces, open windows and diagonal ribs. Pads share coordinates and triangulation with their support layers.

Compression fixes the outsole and prescribes displacement at the upper support. The block test uses parallel platens. Local full-sole loading acts vertically over a 50 mm diameter circle and tapers into adjacent regions. Rib centerlines fold inward along the geometric path. The finite-thickness mesh locates first contact with a wall or neighboring block. Minimum opening is measured within the active zone. Record actual travel when a geometric stop prevents the target 4 mm stroke.

## Layout and kinematics

- The H1 pattern provides a layout reference. Internal sections, connections and material parameters require source geometry or physical samples.
- [Chen et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC4950188/) discuss compatibility, symmetric folding paths and thick panels. The v2 core mirrors adjacent rows and uses a common folding parameter across uniform and graded zones.
- [Chudoba et al.](https://zenodo.org/records/6759486) derive shell geometry from a unit cell. Their thin-shell construction and this study’s platen conditions use separate assumptions.

## Tools

### Origami Simulator and FOLD

The MIT-licensed simulator provides a [Waterbomb SVG](https://github.com/amandaghassaei/OrigamiSimulator/blob/903ef27afcec7113390659935ae884798ed27188/assets/Tessellations/waterbomb.svg) for checking mountain and valley assignments. [FOLD](https://github.com/edemaine/fold/blob/main/doc/spec.md) exchanges vertices, edges and fold angles. Free folding can curl the sheet, so the workbench separately defines support, platen and margin constraints.

### Crane

[Crane](https://narumi.me/crane/) supports origami design in Rhino and Grasshopper. Its examples cover constrained form finding, rigid folding and thick-panel hinges. The project link in the original study could not be verified during the initial review.

### SWOMPS and MERLIN2

[SWOMPS](https://github.com/zzhuyii/OrigamiSimulator) supports flexible creases, panel contact and displacement control. [MERLIN2](https://paulino.scholar.princeton.edu/software/origami-mechanics) simplifies facets and creases using bars and hinges. Use these for offline comparisons with documented material, connection and loading conditions.

## Connections, samples and calibration

- [Bai et al.](https://doi.org/10.1016/j.taml.2024.100509) compare angle, wall thickness and layers in tubular cells. Their quasi-static tests can guide sample selection. Reported forces and absorbed energy apply to the tested specimens.
- A [study of connectors](https://doi.org/10.1016/j.istruc.2025.108658) examines how sheets between adjacent units affect peak force, energy absorption and negative stiffness.
- Record section, thickness, creases, attachment to both supports and same-batch material curves. Test a block and the sole under matching conditions. Document platen size, speed, support, friction, height, first contact, loading and unloading. Reproduce those conditions in a nonlinear solver such as [FEBio](https://febio.org/). Calibrate with the block, then validate displacement and force with an independent full-sole test.

## Reading the v2 shared-edge model

Coverage is the initial plan projection of the faces divided by the available area inside the margin. Density varies with longitudinal half-pitch, blended across two adjacent half-columns at zone boundaries. Zero-thickness rigid faces retain their shared-edge lengths throughout the fold path. The viewport shows lateral sliding and overrun separately. Templates share a 4 mm free stroke.
