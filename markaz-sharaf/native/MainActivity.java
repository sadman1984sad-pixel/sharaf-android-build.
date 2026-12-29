package com.sharaf.markazdokhan;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(FileActionsPlugin.class);
        super.onCreate(savedInstanceState);
    }
}