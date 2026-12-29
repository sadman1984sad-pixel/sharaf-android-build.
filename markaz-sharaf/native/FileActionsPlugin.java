package com.sharaf.markazdokhan;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.core.content.FileProvider;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

@CapacitorPlugin(name = "FileActions")
public class FileActionsPlugin extends Plugin {
    @PluginMethod
    public void saveFile(PluginCall call) {
        String fileName = call.getString("fileName", "markaz-sharaf-backup.json");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mimeType);
        intent.putExtra(Intent.EXTRA_TITLE, fileName);
        startActivityForResult(call, intent, "handleSaveResult");
    }

    @ActivityCallback
    private void handleSaveResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.reject("لم يتم اختيار مكان لحفظ الملف");
            return;
        }
        String data = call.getString("data", "");
        try {
            byte[] bytes = Base64.decode(data, Base64.DEFAULT);
            Uri uri = result.getData().getData();
            try (OutputStream output = getContext().getContentResolver().openOutputStream(uri, "w")) {
                if (output == null) throw new IllegalStateException("تعذر فتح الملف للحفظ");
                output.write(bytes);
                output.flush();
            }
            JSObject ret = new JSObject();
            ret.put("uri", uri.toString());
            ret.put("fileName", call.getString("fileName", ""));
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("فشل حفظ الملف: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void shareFile(PluginCall call) {
        String fileName = call.getString("fileName", "markaz-sharaf-file");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        String data = call.getString("data", "");
        String chooserTitle = call.getString("chooserTitle", "مشاركة ملف مركز شرف");
        try {
            File file = new File(getContext().getCacheDir(), fileName);
            try (FileOutputStream output = new FileOutputStream(file)) {
                output.write(Base64.decode(data, Base64.DEFAULT));
                output.flush();
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType(mimeType);
            send.putExtra(Intent.EXTRA_STREAM, uri);
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(Intent.createChooser(send, chooserTitle));
            call.resolve();
        } catch (Exception e) {
            call.reject("تعذر فتح قائمة المشاركة: " + e.getMessage(), e);
        }
    }
}