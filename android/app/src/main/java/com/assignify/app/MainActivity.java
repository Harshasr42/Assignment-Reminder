package com.assignify.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(AssignifyPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
