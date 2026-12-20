# 0049. Share document tabs and chat across buyer and supplier workspaces

The single-column workspace made people switch away from the conversation to read a document. Both roles now share a shell that can show chat beside the selected document or on its own. Closing a tab only changes local visibility. The person can reopen an available document.

This changes how the Ficha from ADR 0026 and the Oferta from ADR 0023 are presented. The server still determines document access under ADR 0030. Unsaved edits keep navigation locked and a rejected save preserves the typed values. Theme preference is stored in a cookie so the server can apply it on first paint.
