-- Reviews are optional parts. Only editable documents change version.
UPDATE bob.offers SET schema_version = 4 WHERE schema_version = 3 AND status = 'draft';
