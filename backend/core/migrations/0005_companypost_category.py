from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("core", "0004_studentprofile_profile_fields_and_auth"),
    ]

    operations = [
        migrations.AddField(
            model_name="companypost",
            name="category",
            field=models.CharField(blank=True, default="", max_length=120),
        ),
    ]
