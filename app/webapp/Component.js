sap.ui.define([
    "sap/ui/core/UIComponent"
], function (UIComponent) {
    "use strict";

    return UIComponent.extend("excelvalidator.Component", {
        metadata: {
            interfaces: ["sap.ui.core.IAsyncContentCreation"],
            rootView: {
                viewName: "excelvalidator.view.App",
                type: "XML",
                id: "App"
            }
        }
    });
});